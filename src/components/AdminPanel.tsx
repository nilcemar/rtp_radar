"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Eye,
  FileJson,
  Globe,
  KeyRound,
  LogOut,
  Plus,
  Save,
  Shield,
  Sliders,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  CasaItem,
  ComparisonMode,
  ProviderKey,
  RadarConfig,
  SiteConfig,
} from "@/lib/types";

const ADMIN_PROVIDER_OPTIONS: Array<{ key: ProviderKey; label: string }> = [
  { key: "pg", label: "PG Soft" },
  { key: "pragmatic", label: "Pragmatic Play" },
  { key: "tada", label: "Tada / Jili" },
  { key: "cp", label: "CP / Outros" },
];

export function AdminPanel() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [config, setConfig] = useState<RadarConfig | null>(null);
  const [storageMode, setStorageMode] = useState<string | null>(null);
  const [syncMinutesText, setSyncMinutesText] = useState("0, 5");
  const [newAdminPassword, setNewAdminPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [jsonImportText, setJsonImportText] = useState("");
  const [importingJson, setImportingJson] = useState(false);
  const [visitsInput, setVisitsInput] = useState<number>(100);
  const [savingVisits, setSavingVisits] = useState(false);

  const loadConfig = useCallback(async () => {
    const res = await fetch("/api/admin/config", { cache: "no-store" });
    if (res.status === 401) {
      setAuthenticated(false);
      return;
    }
    if (!res.ok) return;
    const data = (await res.json()) as RadarConfig & {
      storageMode?: string;
      visitsCount?: number;
    };
    setConfig(data);
    setStorageMode(data.storageMode || null);
    if (typeof data.visitsCount === "number") {
      setVisitsInput(data.visitsCount);
    }
    setSyncMinutesText(data.syncAtMinutes.join(", "));
    setAuthenticated(true);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/login", { cache: "no-store" });
        const json = (await res.json()) as { authenticated: boolean };
        if (json.authenticated) {
          await loadConfig();
        } else {
          setAuthenticated(false);
        }
      } finally {
        setCheckingAuth(false);
      }
    })();
  }, [loadConfig]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordInput }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setLoginError(json.error || "Senha incorreta.");
        return;
      }
      setPasswordInput("");
      await loadConfig();
    } catch {
      setLoginError("Erro de conexão ao autenticar.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/login", { method: "DELETE" });
    setAuthenticated(false);
    setConfig(null);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setSaveMessage(null);

    const parsedMinutes = syncMinutesText
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 59);

    try {
      const payload: Partial<RadarConfig> = {
        ...config,
        syncAtMinutes: parsedMinutes.length > 0 ? parsedMinutes : [0, 5],
        adminPassword: newAdminPassword.trim() || undefined,
      };

      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error("Falha ao salvar configurações.");
      }

      const updated = (await res.json()) as RadarConfig & {
        storageMode?: string;
        storageError?: string | null;
      };
      setConfig(updated);
      setStorageMode(updated.storageMode || storageMode);
      setSyncMinutesText(updated.syncAtMinutes.join(", "));
      setNewAdminPassword("");
      setSaveMessage(
        updated.storageError
          ? {
              type: "error",
              text: `Salvo em memória, mas falhou ao gravar data/config.json: ${updated.storageError}`,
            }
          : {
              type: "success",
              text: "Configurações salvas e cache atualizado com sucesso!",
            }
      );
    } catch (err) {
      setSaveMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao salvar.",
      });
    } finally {
      setSaving(false);
    }
  }

  function addCasa() {
    if (!config) return;
    const newCasa: CasaItem = {
      id: `casa-${Date.now()}`,
      name: `Casa ${config.casas.length + 1}`,
      url: "https://",
      logoUrl: "",
      active: true,
    };
    setConfig({ ...config, casas: [...config.casas, newCasa] });
  }

  function updateCasa(id: string, patch: Partial<CasaItem>) {
    if (!config) return;
    setConfig({
      ...config,
      casas: config.casas.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  }

  function removeCasa(id: string) {
    if (!config) return;
    setConfig({
      ...config,
      casas: config.casas.filter((c) => c.id !== id),
    });
  }

  function addSite() {
    if (!config) return;
    const nextNum = config.sites.length + 1;
    const newSite: SiteConfig = {
      id: `site-${Date.now()}`,
      label: `Site ${nextNum}`,
      url: "",
      active: true,
    };
    setConfig({ ...config, sites: [...config.sites, newSite] });
  }

  function updateSite(id: string, patch: Partial<SiteConfig>) {
    if (!config) return;
    setConfig({
      ...config,
      sites: config.sites.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  }

  function removeSite(id: string) {
    if (!config) return;
    setConfig({
      ...config,
      sites: config.sites.filter((s) => s.id !== id),
    });
  }

  function updateSiteProviderUrl(
    siteId: string,
    providerKey: ProviderKey,
    value: string
  ) {
    if (!config) return;
    setConfig({
      ...config,
      sites: config.sites.map((s) =>
        s.id === siteId
          ? {
              ...s,
              providerUrls: {
                ...(s.providerUrls || {}),
                [providerKey]: value,
              },
            }
          : s
      ),
    });
  }

  function toggleProvider(key: ProviderKey) {
    if (!config) return;
    const current = config.enabledProviders || ["pg"];
    const exists = current.includes(key);
    const next = exists
      ? current.filter((k) => k !== key)
      : [...current, key];
    if (next.length === 0) return;
    setConfig({ ...config, enabledProviders: next });
  }

  async function handleExportCurrentJson() {
    if (!config) return;
    const formatted = JSON.stringify(config, null, 2);
    setJsonImportText(formatted);
    try {
      await navigator.clipboard.writeText(formatted);
      setSaveMessage({
        type: "success",
        text: "JSON atual carregado abaixo e copiado para a área de transferência!",
      });
    } catch {
      setSaveMessage({
        type: "success",
        text: "JSON atual carregado no campo abaixo.",
      });
    }
  }

  async function handleImportJson() {
    if (!jsonImportText.trim()) return;
    setImportingJson(true);
    setSaveMessage(null);
    try {
      let parsed: unknown = JSON.parse(jsonImportText.trim());
      if (typeof parsed === "string") {
        parsed = JSON.parse(parsed);
      }
      if (
        parsed &&
        typeof parsed === "object" &&
        !Array.isArray(parsed) &&
        "result" in parsed &&
        typeof (parsed as { result?: unknown }).result === "string"
      ) {
        parsed = JSON.parse((parsed as { result: string }).result);
        if (typeof parsed === "string") {
          parsed = JSON.parse(parsed);
        }
      }

      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("O conteúdo colado não é um objeto JSON válido.");
      }

      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });

      if (!res.ok) {
        throw new Error("Falha ao importar configurações.");
      }

      const updated = (await res.json()) as RadarConfig & {
        storageMode?: string;
        storageError?: string | null;
      };
      setConfig(updated);
      setStorageMode(updated.storageMode || storageMode);
      setSyncMinutesText(updated.syncAtMinutes.join(", "));
      setSaveMessage(
        updated.storageError
          ? {
              type: "error",
              text: `Importado em memória, mas falhou ao gravar data/config.json: ${updated.storageError}`,
            }
          : {
              type: "success",
              text: "Configurações importadas e gravadas com sucesso!",
            }
      );
    } catch (err) {
      setSaveMessage({
        type: "error",
        text:
          err instanceof Error
            ? `Erro no JSON: ${err.message}`
            : "JSON inválido.",
      });
    } finally {
      setImportingJson(false);
    }
  }

  async function handleSaveVisits() {
    setSavingVisits(true);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/admin/visits", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count: Number(visitsInput) }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Falha ao atualizar visitantes.");
      }
      const data = (await res.json()) as { count: number };
      setVisitsInput(data.count);
      setSaveMessage({
        type: "success",
        text: `Contador de visitantes atualizado para ${data.count.toLocaleString("pt-BR")}!`,
      });
    } catch (err) {
      setSaveMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Erro ao atualizar visitantes.",
      });
    } finally {
      setSavingVisits(false);
    }
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090b10] text-zinc-400">
        Verificando acesso...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090b10] px-4">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111520] p-6 shadow-2xl">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-white">
                Área Administrativa
              </h1>
              <p className="text-xs text-zinc-400">
                Digite a senha para configurar o RTP Radar
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-zinc-300">
                Senha de Acesso
              </span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Digite sua senha"
                className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
              />
            </label>

            {loginError && (
              <p role="alert" className="text-xs font-medium text-rose-400">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-xl bg-amber-400 py-2.5 text-sm font-extrabold text-zinc-950 transition hover:bg-amber-300 disabled:opacity-60"
            >
              {loggingIn ? "Entrando..." : "Entrar no Admin"}
            </button>

            <p className="text-center text-[11px] text-zinc-500">
              Senha inicial padrão: <code className="text-zinc-300">admin123</code> (altere nas configurações após entrar).
            </p>
          </form>

          <div className="mt-5 border-t border-white/10 pt-4 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar para o Radar
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090b10] text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0d1017]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar ao Radar
            </Link>
            <h1 className="text-base font-extrabold text-white sm:text-lg">
              Configurações do RTP Radar
            </h1>
            {storageMode && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  storageMode === "redis"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : storageMode === "local_file"
                      ? "bg-sky-500/15 text-sky-300"
                      : "bg-amber-500/15 text-amber-300"
                }`}
              >
                {storageMode === "redis"
                  ? "Redis Conectado"
                  : storageMode === "local_file"
                    ? "Arquivo Local"
                    : "Temporário (/tmp)"}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:bg-white/5"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </div>
      </header>

      {config && (
        <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
          <form onSubmit={handleSave} className="space-y-6">
            {saveMessage && (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium ${
                  saveMessage.type === "success"
                    ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-200"
                    : "border-rose-500/40 bg-rose-950/40 text-rose-200"
                }`}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {saveMessage.text}
              </div>
            )}

            {/* Section 1: Parâmetros Gerais */}
            <section className="rounded-2xl border border-white/10 bg-[#111520] p-5">
              <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-amber-400">
                <Sliders className="h-4 w-4" />
                Parâmetros de Filtragem &amp; Atualização
              </h2>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-zinc-300">
                    RTP Alvo (%)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={config.targetRtp}
                    onChange={(e) =>
                      setConfig({ ...config, targetRtp: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-zinc-300">
                    Top Jogos por Site (ex: 5 = até 10 cruzados)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={config.maxGames}
                    onChange={(e) =>
                      setConfig({ ...config, maxGames: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-zinc-300">
                    Intervalo (minutos)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={config.refreshIntervalMinutes}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        refreshIntervalMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-zinc-300">
                    Minutos de Sincronização
                  </span>
                  <input
                    type="text"
                    value={syncMinutesText}
                    onChange={(e) => setSyncMinutesText(e.target.value)}
                    placeholder="0, 5"
                    className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </label>
              </div>

              <div className="mt-4">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-zinc-300">
                    Modo de Comparação entre os 2 Sites
                  </span>
                  <select
                    value={config.comparisonMode}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        comparisonMode: e.target.value as ComparisonMode,
                      })
                    }
                    className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  >
                    <option value="site1_plus_site2">
                      Opção 1: Referência Cruzada (Top N do Site 1 + Top N do Site 2 comparados entre si)
                    </option>
                    <option value="both_above_target">
                      Opção 2: Mostrar SOMENTE jogos &ge; RTP Alvo nos DOIS sites ao mesmo tempo
                    </option>
                  </select>
                </label>
              </div>

              <div className="mt-4">
                <span className="mb-2 block text-xs font-medium text-zinc-300">
                  Provedores Habilitados no Radar
                </span>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {ADMIN_PROVIDER_OPTIONS.map((prov) => {
                    const checked = (config.enabledProviders || ["pg"]).includes(
                      prov.key
                    );
                    return (
                      <label
                        key={prov.key}
                        className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/60 px-3 py-2 text-xs font-medium text-zinc-200"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProvider(prov.key)}
                          className="h-4 w-4 rounded accent-amber-400"
                        />
                        {prov.label}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-900/60 px-3.5 py-2.5 text-xs font-medium text-zinc-200">
                  <input
                    type="checkbox"
                    checked={config.showCasasSuggestions}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        showCasasSuggestions: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-emerald-400"
                  />
                  Mostrar seção &ldquo;Sugestão de casas&rdquo; na página principal
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-900/60 px-3.5 py-2.5 text-xs font-medium text-zinc-200">
                  <input
                    type="checkbox"
                    checked={config.showDonateButton}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        showDonateButton: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-amber-400"
                  />
                  Mostrar botão de doação (PayPal) na página principal
                </label>
              </div>
            </section>

            {/* Section 2: Sites de Scraping com Label */}
            <section className="rounded-2xl border border-white/10 bg-[#111520] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-amber-400">
                    <Globe className="h-4 w-4" />
                    Sites de Scraping / Comparação (com Label)
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Configure o Label exibido nos cards e a URL de cada site. Sites sem URL ou desmarcados ficam inativos.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addSite}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar Site
                </button>
              </div>

              <div className="space-y-3">
                {config.sites.map((site, idx) => (
                  <div
                    key={site.id}
                    className="space-y-2.5 rounded-xl border border-white/10 bg-zinc-900/70 p-3"
                  >
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-center">
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          required
                          value={site.label}
                          onChange={(e) =>
                            updateSite(site.id, { label: e.target.value })
                          }
                          placeholder={`Label do Site ${idx + 1}`}
                          aria-label={`Label do Site ${idx + 1}`}
                          className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-5">
                        <input
                          type="url"
                          value={site.url}
                          onChange={(e) =>
                            updateSite(site.id, { url: e.target.value })
                          }
                          placeholder="URL base (https://...)"
                          aria-label={`URL do Site ${idx + 1}`}
                          className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:justify-end">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-zinc-300">
                          <input
                            type="checkbox"
                            checked={site.active}
                            onChange={(e) =>
                              updateSite(site.id, { active: e.target.checked })
                            }
                            className="h-4 w-4 rounded accent-emerald-400"
                          />
                          Ativo
                        </label>

                        {config.sites.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSite(site.id)}
                            aria-label={`Remover ${site.label}`}
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 border-t border-white/5 pt-2 sm:grid-cols-2 lg:grid-cols-4">
                      {ADMIN_PROVIDER_OPTIONS.map((prov) => (
                        <label key={prov.key} className="block">
                          <span className="mb-0.5 block text-[10px] font-medium text-zinc-400">
                            URL {prov.label} (opcional)
                          </span>
                          <input
                            type="url"
                            value={site.providerUrls?.[prov.key] || ""}
                            onChange={(e) =>
                              updateSiteProviderUrl(
                                site.id,
                                prov.key,
                                e.target.value
                              )
                            }
                            placeholder="Auto-detectar"
                            className="w-full rounded-lg border border-white/10 bg-zinc-950/80 px-2 py-1 text-xs text-zinc-200 placeholder-zinc-600 focus:border-amber-400 focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Section 3: Cadastro de Casas (Links de Indicação) */}
            <section className="rounded-2xl border border-white/10 bg-[#111520] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-amber-400">
                    Cadastro de Casas (Botão &ldquo;Jogar&rdquo; Aleatório)
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    A cada clique em &ldquo;Jogar&rdquo;, uma casa ativa desta lista é sorteada para abrir com seu link de indicação.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addCasa}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar Casa
                </button>
              </div>

              <div className="space-y-3">
                {config.casas.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-zinc-500">
                    Nenhuma casa cadastrada. Clique em &ldquo;Adicionar Casa&rdquo;.
                  </p>
                ) : (
                  config.casas.map((casa) => (
                    <div
                      key={casa.id}
                      className="grid grid-cols-1 gap-2.5 rounded-xl border border-white/10 bg-zinc-900/70 p-3 sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          required
                          value={casa.name}
                          onChange={(e) =>
                            updateCasa(casa.id, { name: e.target.value })
                          }
                          placeholder="Nome da Casa"
                          aria-label="Nome da Casa"
                          className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <input
                          type="url"
                          required
                          value={casa.url}
                          onChange={(e) =>
                            updateCasa(casa.id, { url: e.target.value })
                          }
                          placeholder="https://casa.com/?ref=seu-id"
                          aria-label="URL de indicação da Casa"
                          className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <input
                          type="url"
                          value={casa.logoUrl || ""}
                          onChange={(e) =>
                            updateCasa(casa.id, { logoUrl: e.target.value })
                          }
                          placeholder="URL da Logo (opcional)"
                          aria-label="URL da Logo da Casa"
                          className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-zinc-300">
                          <input
                            type="checkbox"
                            checked={casa.active}
                            onChange={(e) =>
                              updateCasa(casa.id, { active: e.target.checked })
                            }
                            className="h-4 w-4 rounded accent-emerald-400"
                          />
                          Ativa
                        </label>

                        <button
                          type="button"
                          onClick={() => removeCasa(casa.id)}
                          aria-label={`Remover ${casa.name}`}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Section 4: Segurança & Visitantes */}
            <section className="rounded-2xl border border-white/10 bg-[#111520] p-5">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div>
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-amber-400">
                    <KeyRound className="h-4 w-4" />
                    Segurança do Admin
                  </h2>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-zinc-300">
                      Alterar Senha (deixe em branco para manter a atual)
                    </span>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={newAdminPassword}
                      onChange={(e) => setNewAdminPassword(e.target.value)}
                      placeholder="Nova senha"
                      className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  </label>
                </div>

                <div>
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-emerald-400">
                    <Eye className="h-4 w-4" />
                    Contador de Visitantes (visits.json)
                  </h2>
                  <div className="flex items-end gap-2">
                    <label className="block flex-1">
                      <span className="mb-1 block text-xs font-medium text-zinc-300">
                        Total atual exibido (mín. 100)
                      </span>
                      <input
                        type="number"
                        min={100}
                        value={visitsInput}
                        onChange={(e) =>
                          setVisitsInput(Number(e.target.value))
                        }
                        className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleSaveVisits}
                      disabled={savingVisits}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {savingVisits ? "Salvando..." : "Atualizar"}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 5: Importar / Exportar JSON */}
            <section className="rounded-2xl border border-white/10 bg-[#111520] p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-amber-400">
                    <FileJson className="h-4 w-4" />
                    Importar / Exportar JSON (Backup e Migração)
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Cole aqui o JSON copiado do Upstash (<code className="text-zinc-300">rtp_radar_config</code>) ou de outro servidor para substituir toda a configuração de uma vez.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleExportCurrentJson}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Carregar / Copiar JSON Atual
                </button>
              </div>

              <textarea
                rows={7}
                value={jsonImportText}
                onChange={(e) => setJsonImportText(e.target.value)}
                placeholder='Cole aqui o JSON (ex: {"targetRtp": 96, "sites": [...], "casas": [...]})'
                className="w-full rounded-xl border border-white/10 bg-zinc-950 p-3 font-mono text-xs text-zinc-200 placeholder-zinc-600 focus:border-amber-400 focus:outline-none"
              />

              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={handleImportJson}
                  disabled={importingJson || !jsonImportText.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {importingJson ? "Importando..." : "Importar e Substituir Config"}
                </button>
              </div>
            </section>

            {/* Submit */}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-6 py-3 text-sm font-extrabold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? "Salvando..." : "Salvar Configurações"}
              </button>
            </div>
          </form>
        </main>
      )}
    </div>
  );
}
