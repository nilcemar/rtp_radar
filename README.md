# RTP Radar

Painel web em **Next.js (TypeScript + Tailwind CSS)** para monitoramento e comparação cruzada de **RTP / Distribuição** de jogos de slot em tempo real, com análise de apostas recomendadas (**Mínima**, **Padrão** e **Máxima**) e área administrativa configurável.

---

## ⚠️ Aviso Legal e Caráter Experimental

> **Este projeto tem caráter estritamente experimental e educacional.**  
> O código e suas funcionalidades **não possuem qualquer vínculo, afiliação, parceria ou responsabilidade legal ou jurídica** com quaisquer sites, plataformas ou serviços externos eventualmente consultados ou configurados pelo usuário. Toda configuração de URLs, parâmetros e links externos é de inteira responsabilidade de quem executa a aplicação.

---

## Funcionalidades

- **Comparação Cruzada Multi-Site**:
  - Coleta em paralelo os dados de múltiplos sites configurados (com **Label** personalizada para cada fonte).
  - Realiza **referência cruzada** dos melhores jogos de cada fonte e prioriza na ordenação os jogos presentes em mais sites e com maior RTP.
  - Calcula e exibe automaticamente a **Média das leituras** entre as fontes em cada card.
- **Análise de Apostas**:
  - Barras de desempenho para **Aposta Mínima**, **Aposta Padrão** e **Aposta Máxima**, destacando qual faixa está melhor no momento.
  - Bloco de **Apostas Sugeridas** (`Bet Bônus`, `Bet Conexão`, `Bet Extra`, `Padrão` e `Máxima`) quando disponível na fonte.
- **Sincronização Agendada**:
  - Atualização automática sincronizada com o relógio (padrão nos minutos `:00` e `:05`, de 5 em 5 minutos) e contador regressivo na interface.
- **Filtros na Tela Principal**:
  - Busca por nome do jogo, filtro por melhor faixa de aposta, critério de exibição, favoritos (salvos localmente no navegador) e filtro rápido de RTP.
- **Área Administrativa Protegida (`/admin`)**:
  - Protegida por senha configurável (via cookie HTTP-only assinado).
  - Permite configurar sem alterar código:
    - **RTP alvo (%)**
    - **Quantidade de jogos Top por site**
    - **Intervalo e minutos de sincronização**
    - **Modo de comparação** (referência cruzada entre os Top N de cada site ou apenas jogos acima do alvo em todos os sites ativos)
    - **Sites de comparação** (Label, URL e ativação/desativação dinâmica)
    - **Cadastro de Casas / Links de Indicação** (ao clicar em **Jogar ▶**, uma casa ativa é sorteada aleatoriamente para abrir o link configurado).

---

## Stack Utilizada

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS v4**
- **Cheerio** para parsing HTML/SSR e extração estruturada
- **Lucide React** para ícones

---

## Como Executar

1. Instale as dependências:

```bash
npm install
```

2. Inicie o servidor de desenvolvimento:

```bash
npm run dev
```

3. Acesse no navegador:
- **Dashboard Principal**: `http://localhost:3000`
- **Área Administrativa**: `http://localhost:3000/admin` (senha inicial padrão: `admin123` — altere após o primeiro acesso no próprio painel ou via variável de ambiente `ADMIN_PASSWORD`).

> Na primeira execução, o arquivo `data/config.json` é criado automaticamente (ignorado pelo Git). Acesse `/admin` para cadastrar os **Sites de Comparação** (Label e URL), definir o **RTP alvo**, o **intervalo de sincronização** e as **Casas** do botão **Jogar**.

4. Para build de produção:

```bash
npm run build
npm start
```

---

## Estrutura Principal

- `src/app/page.tsx` — Página principal do Radar
- `src/app/admin/page.tsx` — Painel administrativo protegido
- `src/app/api/radar/route.ts` — Endpoint de coleta, cruzamento e comparação
- `src/app/api/play/route.ts` — Sorteio aleatório entre as casas ativas cadastradas
- `src/app/api/admin/` — Autenticação e persistência de configurações
- `src/lib/scraper.ts` — Motor de scraping, normalização e ordenação cruzada
- `src/lib/config.ts` — Leitura e gravação de configurações em `data/config.json`
- `src/components/SlotCard.tsx` — Card visual com indicadores, barras e apostas sugeridas

---

## Apoie o Projeto (Doações)

Se este projeto foi útil para você, considere apoiar o desenvolvimento:

### Criptomoeda (USDT)
- **TRC20 (Tron):** `TJhPJSukznySMnYgH3NkGVp1yFAptNkzKH`
- **ERC20 (Ethereum):** `0xf90e45d1ad21b54daff073dacdf08c695fca8998`
- **BEP20 (BNB Smart Chain):** `0xf90e45d1ad21b54daff073dacdf08c695fca8998`

### PayPal
[![Faça doações com o botão do PayPal](https://www.paypalobjects.com/pt_BR/BR/i/btn/btn_donateCC_LG.gif)](https://www.paypal.com/donate/?hosted_button_id=BAH5WCKSZLBQW)
