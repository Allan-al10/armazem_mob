# Auditoria de lacunas — Estoque Fácil

> **Documento-base:** `Estoque Fácil — Requisitos para finalizar.pdf` (5 páginas, 20/11/2026)
> **Código auditado:** branch `main`, commit `a83d17e` (21/11/2026)
> **Método:** leitura integral do backend (`convex/`) e do app (`src/`), execução de typecheck, lint, testes, `expo-doctor` e `npm audit`.
> **Legenda:** ✅ Feito · 🟡 Parcial · ❌ Pendente

---

## 1. Resumo executivo

O projeto deixou de ser um protótipo de interface: existe backend Convex com banco, autenticação, isolamento por loja, vendas transacionais, estoque com histórico, fiado com pagamentos parciais, push de lembretes e uma base de testes real. **Dos 67 requisitos do PDF, 16 estão atendidos (24%), 24 estão parciais (36%) e 27 seguem pendentes (40%).**

O que impede o lançamento hoje, em ordem de risco:

1. **Não existe exclusão de conta nem exportação de dados** — exigência da Apple e do Google e direito básico da LGPD. Também não há política de privacidade nem termos de uso.
2. **Não existe recuperação de conta** — para um público 50+, esquecer a senha ou trocar de celular é o caso mais comum; hoje a conta fica inacessível.
3. **Ambiente de teste aponta para o deployment de produção** (`dynamic-swan-561`) — qualquer teste suja dados reais, e não há CI/CD nem ambientes separados.
4. **Isolamento entre lojas não tem teste automatizado** — o código está correto na leitura que fiz, mas o PDF exige que isso seja provado, não presumido.
5. **Sem backup documentado, sem monitoramento e sem trilha de auditoria por usuário** — não há como saber quem fez o quê nem quanto dado se aceita perder.
6. **Venda sem chave de idempotência** — toque duplo é bloqueado na UI, mas um retry de rede pode duplicar a venda.
7. **Sem bloqueio do app ao voltar do segundo plano** e sem proteção contra captura de tela — dados de clientes ficam expostos na lista de apps recentes.

O núcleo operacional (vender, dar entrada, fiado, nota em PDF, relatórios por mês, fuso horário local, acessibilidade básica) está sólido e pode ser evoluído sem reescrita.

---

## 2. Panorama por área

| Área do PDF | ✅ | 🟡 | ❌ | Total |
|---|---:|---:|---:|---:|
| 1. Dados e servidor | 4 | 3 | 3 | 10 |
| 2. Login | 2 | 3 | 3 | 8 |
| 3. Recuperação de conta | 0 | 0 | 5 | 5 |
| 4. Segurança | 3 | 3 | 2 | 8 |
| 5. Privacidade e LGPD | 0 | 2 | 2 | 4 |
| 6. Fiscal e pagamento | 2 | 2 | 1 | 5 |
| 7. Funcionalidades | 4 | 7 | 3 | 14 |
| 8. Acessibilidade | 0 | 2 | 2 | 4 |
| 9. Engenharia | 1 | 1 | 3 | 5 |
| 10. Publicação e operação | 0 | 1 | 3 | 4 |
| **Total** | **16** | **24** | **27** | **67** |

---

## 3. Requisitos, um a um

### 3.1 Dados e servidor

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| D1 | Banco de dados no servidor e API autenticada | ✅ | `convex/schema.ts` (10 tabelas de negócio + tabelas de auth); `convex/lib.ts:9-24` | — |
| D2 | Separação rigorosa entre contas, **testada** | 🟡 | Toda função valida a loja: `sales.ts:255,331,495,638`, `products.ts:54`, `stock.ts:80,228,280`, `credits.ts:143,189,216`; `lib.ts:9` | Nenhum teste cria 2 lojas e tenta acesso cruzado |
| D3 | Funcionar sem internet, sincronizar e resolver conflito | ❌ | `src/lib/storage.ts:39-42` guarda só sessão/preferências | Sem cache local de dados, sem fila de mutações, sem NetInfo, sem regra de conflito |
| D4 | Valores em centavos inteiros | ✅ | `schema.ts:91,108,126-127,155-157`; `src/lib/money.ts:1-4`; `sales.ts:356` | — |
| D5 | Venda + baixa de estoque na mesma transação | ✅ | Mutation única e atômica: `sales.ts:161-479` | — |
| D6 | Estoque nunca negativo | ✅ | Validação antes de gravar: `sales.ts:350-354` | — |
| D7 | Evitar venda duplicada (toque duplo / queda de rede) | 🟡 | Botão desabilitado durante o envio: `ConfirmDialog.tsx:44-52`; sem chave de idempotência | Retry de rede ainda pode criar 2 vendas |
| D8 | Histórico imutável com data e responsável; cancelar em vez de apagar | 🟡 | `stockMovements` append-only (`schema.ts:164-178`; `sales.ts:441-450`); venda cancelada em vez de apagada (`sales.ts:631-696`) | Sem campo de responsável; `sales.ts:662` apaga o fiado no cancelamento |
| D9 | Backup com restauração testada e RPO/RTO | ❌ | Nenhuma referência no repositório | Habilitar backup do Convex, documentar metas e testar restauração |
| D10 | Exclusão de conta em cascata | ❌ | `convex/users.ts` só tem queries | Mutation `deleteAccount` cobrindo loja, produtos, vendas, clientes, fiados, tokens e `authAccounts` |

### 3.2 Login

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| L1 | Entrada simples: telefone + código ou e-mail + senha | 🟡 | E-mail + senha (`login.tsx`) e Google (`auth.ts:44-69`) | Login por telefone/SMS/WhatsApp não existe |
| L2 | PIN ou biometria para reabrir o app | ❌ | Sem `expo-local-authentication` no projeto | Bloqueio por PIN/biometria e timeout de inatividade |
| L3 | Senha com hash forte e mínimo razoável | ✅ | Scrypt do `@convex-dev/auth` (Lucia); mínimo de 8 em `auth.ts:36-40` | — |
| L4 | Verificação contra senhas vazadas | ❌ | Sem integração com HIBP ou lista local | Adicionar checagem no cadastro/troca |
| L5 | Sessão em cofre do sistema, logout global e lista de aparelhos | 🟡 | `expo-secure-store` em `storage.ts:4-8` e `_layout.tsx:33` | Sem "sair de todos os aparelhos" e sem lista de sessões |
| L6 | Proteção contra força bruta e login suspeito | 🟡 | Limite embutido do Convex Auth (`TooManyFailedAttempts`) tratado em `password.ts:41` e `login.tsx:114` | Sem configuração explícita, sem detecção de anomalia, sem aviso de aparelho novo |
| L7 | Funcionários com papéis e permissões no servidor | ❌ | Modelo é um único `ownerId` por loja (`schema.ts:30-49`) | Tabela de membros/papéis (dono, vendedor, estoquista) e checagem em cada mutation |
| L8 | Tela de entrada acessível e com ajuda | ✅ | Textos grandes, erros em pt-BR e `helpKey="login"` (`login.tsx:201-303`) | — |

### 3.3 Recuperação de conta

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| R1 | Esqueci senha/código com código de uso único e expiração | ❌ | Não há link nem fluxo em `login.tsx` | Provedor de e-mail/SMS + tokens de reset com expiração |
| R2 | Troca de celular/número com confirmação e aviso ao antigo | ❌ | — | Fluxo guiado + notificação ao contato/aparelho antigo |
| R3 | Não revelar se telefone/e-mail está cadastrado | ❌ | `users.accountStatus` é público e revela existência e método (`users.ts:10-49`); a UI usa isso de propósito (`login.tsx:70-97`) | Redesenhar o fluxo para não enumerar contas |
| R4 | Recuperação assistida e/ou código de reserva | ❌ | — | Processo de suporte com verificação e prazo; código de emergência |
| R5 | Alertas em mudança de senha/telefone/e-mail | ❌ | — | Envio de aviso ao dono em toda alteração sensível |

> **R3 é um conflito de produto:** o app pergunta ao servidor se o e-mail existe para decidir entre entrar e completar o cadastro. Isso melhora a UX, mas entrega enumeração de contas. A correção exige mudar o fluxo (ex.: sempre pedir senha e tratar "conta não existe" de forma genérica) ou aceitar o risco com rate limit e monitoramento.

### 3.4 Segurança

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| S1 | TLS em trânsito | ✅ | `EXPO_PUBLIC_CONVEX_URL=https://…` (`.env.production`); Convex usa WSS | — |
| S2 | Banco criptografado e PII com proteção adicional | 🟡 | Depende da criptografia em repouso do Convex Cloud | Sem criptografia em nível de campo para telefone/endereço/CNPJ |
| S3 | Regras no servidor, validação de campos, anti-injeção | ✅ | Validadores Convex + limites de tamanho em todas as mutations; preço recalculado no servidor (`sales.ts:365-374`) | — |
| S4 | Segredos fora do código e acessos restritos | ✅ | Credenciais Google via `process.env` (`googleConfig.ts`); `.env*.local` ignorado; `npm audit`/grep não acharam chaves | Sem documentação de gestão de segredos/2FA da equipe; `.env.production` é versionado (só URLs públicas) |
| S5 | Varredura de dependências, revisão e pentest (MASVS) | 🟡 | `npm audit`: 3 moderadas (`minimatch` via Expo); `expo-doctor`: 19/20, 5 pacotes desatualizados | Sem Dependabot/Renovate, sem CI, sem pentest ou checklist MASVS |
| S6 | Logs, monitoramento e plano de incidentes | ❌ | Só o dashboard do Convex; logs de console no app | Sentry/crash reporting, alertas, log de ações administrativas, plano escrito |
| S7 | Bloqueio ao voltar ao app, esconder em recentes, root/jailbreak | ❌ | Nada em `app.json` ou no código | `expo-local-authentication`, `expo-screen-capture`, detecção de root |
| S8 | Aviso claro ao compartilhar nota com dados do cliente | 🟡 | Aviso fiscal em `sale.ts:157` e `sale.ts:300` | Falta aviso de privacidade ao usar WhatsApp/SMS |

### 3.5 Privacidade e LGPD

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| P1 | Política de privacidade e termos em linguagem simples, aceitos no cadastro | ❌ | Nenhuma referência a "privacidade", "termos", "LGPD" ou "consentimento" no código | Páginas/links + aceite com data no cadastro |
| P2 | Responsabilidade sobre dados de terceiros e minimização | 🟡 | Coleta apenas nome, telefone e endereço (`schema.ts:72-81`), com finalidade clara | Sem texto de responsabilidade nem base legal |
| P3 | Direitos do titular: ver, corrigir, exportar e apagar | 🟡 | Ver/corrigir dados da loja (`meu-cadastro.tsx`); exportar e apagar não existem | Exportação (JSON/PDF) e exclusão in-app |
| P4 | Retenção definida, canal de privacidade e comunicação à ANPD | ❌ | — | Política de retenção, canal e procedimento de incidente |

> **P3 é bloqueador de loja:** Apple (App Store Review Guidelines 5.1.1(v)) e Google Play exigem exclusão de conta dentro do app quando há criação de conta.

### 3.6 Questões fiscais e de pagamento

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| F1 | Nota não é NF-e; aviso "sem valor fiscal" | ✅ | "Comprovante simples, não substitui documento fiscal" em `sale.ts:157` e `sale.ts:300` | Integração fiscal, se o negócio exigir (decisão de produto) |
| F2 | Pix e cartão como rótulos, deixando explícito que não há cobrança | 🟡 | Rótulos em `sale.ts:18-23` | Falta texto explícito de que o app não processa pagamento |
| F3 | Fiado com pagamento parcial e histórico por cliente | ✅ | `credits.ts:201-263`, `credits.byCustomer`, `CreditPaymentDialog.tsx` | — |
| F4 | Juros/multa no fiado (opcional) | ❌ | — | Definir regra e calcular no servidor |
| F5 | CNPJ validado e, de preferência, consulta à base oficial | 🟡 | Dígitos verificadores em `validation.ts:36-60`; unicidade em `stores.ts:117-123` | Consulta à Receita (BrasilAPI/MinhaReceita) |

### 3.7 Funcionalidades

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| F6 | Editar produto | 🟡 | Preço, limite, desconto e ativo em `products.ts:62-135` | Nome e unidade não são editáveis |
| F7 | Editar/cancelar venda e devoluções | 🟡 | Cancelamento com devolução ao estoque (`sales.ts:631-696`) | Edição de venda e devolução parcial |
| F8 | Cliente reutilizável | ✅ | `customers` + sugestões e dedupe (`sales.ts:276-293`; `vender.tsx`) | Sem CRUD/edição de cliente fora da venda (desejável) |
| F9 | Contagem de inventário e ajuste com motivo | 🟡 | Ajuste com motivo livre em `stock.ts:217-267` | Modo de contagem guiada e motivos padronizados |
| F10 | Custo médio ponderado | ❌ | `stock.ts:176-186` substitui `lastUnitCostCents` pelo custo novo | Média ponderada por quantidade |
| F11 | Fuso horário local (não UTC) | ✅ | `date.ts:33-50` usa data local; relatório usa offset do aparelho (`sales.ts:562-609`) | Revisar validação de "data no passado" no servidor (`sales.ts:224-231`), que roda em UTC com tolerância de 24 h |
| F12 | Avisos reais de fiado vencendo | ✅ | Push Expo + cron horário (`reminders.ts`, `crons.ts:8-18`) | Validar em aparelho físico (pendente no `RELATORIO.md`) |
| F13 | Aviso de estoque baixo por push | ❌ | Cron só trata fiado (`crons.ts`) | Job + preferência + texto |
| F14 | Nota em PDF/imagem | 🟡 | PDF via `expo-print` e compartilhamento (`nota/[id].tsx:159-196`) | Imagem; impressão térmica Bluetooth |
| F15 | Exportar relatórios, filtros e busca | 🟡 | Navegação por mês (`vendas.tsx:45-105`) | Exportação PDF/planilha e busca no registro |
| F16 | Fotos, código de barras, categorias e fornecedores | ❌ | Sem câmera/barcode/categorias; fornecedor é texto livre (`stock.ts:151-154`) | Módulos de mídia, categorias e cadastro de fornecedores |
| F17 | Estados de carregando/erro/vazio/sem internet em toda tela | 🟡 | Loading/vazio nas listas principais; `ErrorBanner` em 3 telas | Estado de erro global com "tentar de novo" e estado offline |
| F18 | Máscaras e validação (telefone, CNPJ, negativo, acima do estoque) | ✅ | `validation.ts`, `MoneyInput`, validação de quantidade no servidor (`sales.ts:342-354`) | — |
| F19 | Tutorial, ajuda e canal de suporte humano | 🟡 | Tutorial por tela, `HelpModal` e leitura em voz alta (`help.ts`) | Botão de suporte humano (WhatsApp) |

### 3.8 Acessibilidade e público real

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| A1 | Teste com 5–8 pessoas acima de 50 | ❌ | `RELATORIO.md:37-42` registra como não executado | Sessões moderadas com meta de venda em 2 min |
| A2 | TalkBack/VoiceOver e tamanho de fonte do sistema | 🟡 | ~102 atributos de acessibilidade; 3 escalas de fonte (`configuracoes.tsx`) | Auditoria tela a tela; validar escala do sistema |
| A3 | WCAG 2.2 AA (contraste, alvos, foco, rótulos) | ❌ | Não verificado | Checklist + correções; alguns botões têm 40 px de largura (abaixo dos 44 pt recomendados pela Apple) |
| A4 | Tutorial curto e opcional, central de ajuda, suporte humano | 🟡 | Tutorial/ajuda/leitura em voz ✅ | Central única e contato humano |

### 3.9 Qualidade de engenharia

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| E1 | App de verdade para as lojas | ✅ | Expo SDK 58, bundle IDs e ícones (`app.json:10-25`), projeto EAS (`app.json:68-71`), perfis (`eas.json`) | Build de produção e validação em aparelho ainda não executados |
| E2 | Testes automáticos de cálculos e fluxos críticos | 🟡 | 83 testes/13 arquivos (`npm test`); dinheiro, desconto, relatório, vendas, estoque, auth | Sem teste de isolamento entre lojas, sem testes de tela e sem e2e |
| E3 | Ambientes separados e entrega contínua | ❌ | Sem `.github/`; `README.md:33` diz que testes usam o deployment de produção `dynamic-swan-561` | CI (lint/typecheck/test/build), dev/homolog/prod e deploy automatizado |
| E4 | Monitoramento de erros, métricas e alertas | ❌ | Sem Sentry/analytics | Instrumentação + alertas |
| E5 | Versionamento de API e migrações seguras | ❌ | Sem estratégia documentada | Convenção de migração e compatibilidade com versões antigas |

### 3.10 Publicação e operação

| ID | Requisito | Status | Evidência | O que falta |
|---|---|---|---|---|
| O1 | Contas Apple/Google, ícone, splash, capturas e descrição | 🟡 | Ícone/splash/bundle IDs prontos (`app.json`) | Contas, screenshots, descrição e classificação etária |
| O2 | Formulários de privacidade das lojas | ❌ | — | Rótulos Apple e "Segurança dos dados" Google |
| O3 | TestFlight/teste interno e lançamento gradual | ❌ | Não executado (`RELATORIO.md:31-33`) | Builds de teste e rollout |
| O4 | Suporte, plano de negócio e rotina de acompanhamento | ❌ | — | Canal, modelo de cobrança e processo de reviews |

---

## 4. Segurança — achados priorizados

| # | Severidade | Achado | Evidência | Recomendação |
|---|---|---|---|---|
| 1 | **Alta** | Sem exclusão de conta e sem exportação de dados | `convex/users.ts` | Mutation transacional + limpeza de `authAccounts`, `authSessions` e `pushTokens`; exportação JSON |
| 2 | **Alta** | Enumeração de contas | `users.ts:10-49`, `login.tsx:70-97` | Fluxo genérico + rate limit por IP/e-mail; não devolver `hasPassword/hasGoogle` antes da autenticação |
| 3 | **Alta** | Testes contra o deployment de produção | `README.md:33`, `.env.development.local`, `eas.json:13-16` | Deployment `dev` separado (já existe `amiable-stork-958`), CI com `convex deploy` por ambiente |
| 4 | **Média** | Venda duplicável em retry | `sales.ts:161` | `clientRequestId` + índice único `by_store_and_clientRequestId`; devolver a venda existente |
| 5 | **Média** | Sem trilha de auditoria por usuário | `stockMovements` sem `userId` | Adicionar `actorId` e registrar em venda, cancelamento, ajuste e entrada |
| 6 | **Média** | Sem monitoramento nem plano de incidentes | — | Sentry + alertas no Convex + runbook |
| 7 | **Média** | Sem bloqueio do app/proteção de tela | — | PIN/biometria, timeout, `expo-screen-capture` |
| 8 | **Média** | PII sem proteção adicional | `schema.ts:72-81` | Criptografia em nível de campo ou tokenização para telefone/endereço |
| 9 | **Baixa** | Token de push pode ser reatribuído por quem souber o valor | `reminders.ts:204-225` | Vincular token ao dispositivo e exigir confirmação |
| 10 | **Baixa** | 3 vulnerabilidades moderadas e 5 pacotes Expo desatualizados | `npm audit`, `expo-doctor` | `npx expo install --fix` e Dependabot |

**O que está bem:** senhas com Scrypt, tokens no SecureStore, autorização no servidor em todas as funções, preço recalculado no servidor (o cliente não consegue forjar desconto), validação de entrada consistente, respostas que não vazam dados de outra loja e ausência de segredos no repositório.

---

## 5. Desempenho — achados priorizados

| # | Severidade | Achado | Evidência | Recomendação |
|---|---|---|---|---|
| 1 | **Alta** | `sales.overview` carrega **todo o histórico** de vendas e itens | `sales.ts:585` (`from: 0`), `loadSalesReport` sem limite | Agregados mensais mantidos na transação ou limite de 12–24 meses + paginação |
| 2 | **Média** | `sales.report` faz N+1 consultas de itens por venda | `sales.ts:121-142` | Aceitável para 1 mês; monitorar e migrar para agregação se crescer |
| 3 | **Média** | Listas em `ScrollView` + `map`, sem virtualização | `Screen.tsx:47`, `estoque.tsx:77` | `FlatList`/`FlashList` em produtos, clientes e fiados |
| 4 | **Média** | `credits.debtors` carrega todos os fiados e faz `get` por cliente | `credits.ts:67-117` | Limitar a saldos abertos com índice e paginar |
| 5 | **Baixa** | `products.list`/`customers.list` sem paginação | `products.ts:26-44` | Paginar quando passar de ~500 itens |
| 6 | **Baixa** | `dashboard.summary` sem limite de período | `dashboard.ts:22` | Reutilizar `validateReportPeriod` |

**O que está bem:** índices corretos para as consultas quentes (`sales.by_store_and_createdAt`, `saleItems.by_sale`, `credits.by_store_and_dueDate`), paginação em `listRecent` (`take`), limite de 1 ano no relatório e mutations atômicas.

---

## 6. Decisões de produto necessárias

1. **Offline:** o app será offline-first (cache local + fila + resolução de conflito) ou online-only com aviso claro? O PDF pede offline; isso é a maior mudança arquitetural restante.
2. **Login:** investir em telefone + SMS/WhatsApp (custo por mensagem) ou manter e-mail + senha com recuperação por e-mail?
3. **Funcionários:** papéis são necessários no lançamento ou podem ficar para a fase 2?
4. **Fiscal:** apenas o aviso atual ou integração com emissor de NF-e/NFC-e?
5. **Pagamentos:** continuar como registro ou integrar Pix/cartão de verdade?
6. **Backup:** qual RPO/RTO aceitável e qual plano do Convex contratar?

---

## 7. Roadmap sugerido

### P0 — bloqueadores de lançamento

| Item | Requisito | Esforço |
|---|---|---|
| Exclusão de conta + exportação de dados | D10, P3 | M |
| Política de privacidade, termos e aceite | P1 | P |
| Recuperação de senha por e-mail | R1 | M |
| Remover enumeração de contas | R3 | M |
| Testes de isolamento entre lojas | D2 | P |
| CI + ambientes dev/prod separados | E3 | P |
| Backup documentado + teste de restauração | D9 | P |
| Monitoramento (Sentry + alertas) | S6, E4 | P |
| Idempotência da venda | D7 | P |
| Limitar `sales.overview` | Perf 1 | P |
| Bloqueio do app + proteção de tela | L2, S7 | M |
| Texto explícito sobre Pix/cartão | F2 | P |

### P1 — logo depois

Papéis e permissões (L7), custo médio ponderado (F10), push de estoque baixo (F13), exportação de relatórios e busca (F15), estados de erro/offline em todas as telas (F17), auditoria por usuário (D8), aviso de aparelho novo (L6), recuperação assistida (R4), suporte humano no app (F19), testes e2e, varredura de dependências no CI.

### P2 — evolução

Código de barras e fotos (F16), impressão térmica Bluetooth (F14), integração fiscal (F1), pagamentos reais (F2), juros no fiado (F4), consulta de CNPJ na Receita (F5), WCAG 2.2 AA formal (A3) e pentest MASVS (S5).

---

## 8. Quick wins (até 1 dia cada)

1. Criar teste de isolamento com 2 lojas em `convex/sales.test.ts` e `convex/products.test.ts`.
2. Adicionar `.github/workflows/ci.yml` com `npm ci`, `npm run typecheck`, `npm run lint` e `npm test`.
3. Apontar `.env.development.local` e os perfis de desenvolvimento para `amiable-stork-958`.
4. Rodar `npx expo install --fix` e atualizar os 5 pacotes sinalizados.
5. Adicionar aviso de privacidade ao lado dos botões de WhatsApp/SMS.
6. Adicionar texto "o app registra o pagamento, mas não cobra" nas formas de pagamento.
7. Limitar `sales.overview` aos últimos 24 meses.
8. Criar `README` de operação com backup, monitoramento e runbook.
9. Adicionar `clientRequestId` em `sales.create` e índice único.
10. Corrigir `RELATORIO.md` (desatualizado) ou arquivá-lo em `docs/`.

---

## 9. Validações executadas

| Verificação | Resultado |
|---|---|
| `npm run typecheck` | ✅ Passou |
| `npm run lint` | ✅ Passou |
| `npm test` | ✅ 13 arquivos, 83 testes |
| `npx expo-doctor` | 🟡 19/20 checks; 5 pacotes desatualizados |
| `npm audit --omit=dev` | 🟡 3 moderadas, 0 altas/críticas |
| Leitura do código | ✅ Backend completo e telas principais |
| Build nativo / aparelho físico | ⏳ Não executado nesta auditoria |
| Teste com usuários 50+ | ⏳ Não executado |

**Premissas:**
- As mutations do Convex são transacionais e serializáveis por garantia da plataforma; por isso D5 foi marcado como feito.
- A criptografia em repouso depende do provedor Convex Cloud; não há configuração no repositório.
- Não foi possível inspecionar as variáveis de ambiente do deployment (JWT, Google OAuth); a auditoria cobre apenas o que está versionado.

---

## 10. Anexo — onde cada área vive no código

| Área | Arquivos principais |
|---|---|
| Schema e validadores | `convex/schema.ts`, `convex/validators.ts` |
| Isolamento por loja | `convex/lib.ts` (`requireStore`) |
| Vendas e relatórios | `convex/sales.ts`, `src/lib/salesReport.ts`, `src/app/(app)/vendas.tsx` |
| Estoque | `convex/stock.ts`, `convex/products.ts`, `src/app/(app)/chegou-mercadoria.tsx` |
| Fiado | `convex/credits.ts`, `src/app/(app)/fiado/[id].tsx` |
| Autenticação | `convex/auth.ts`, `convex/authAccount.ts`, `convex/password.ts`, `src/app/(auth)/login.tsx` |
| Nota e PDF | `src/lib/sale.ts`, `src/app/(app)/nota/[id].tsx` |
| Push | `convex/reminders.ts`, `convex/crons.ts`, `src/lib/push.ts` |
| Preferências e acessibilidade | `src/theme.ts`, `src/themeContext.tsx`, `src/app/(app)/configuracoes.tsx` |
| Testes | `convex/*.test.ts`, `src/lib/*.test.ts` |
