# BarberApp | FIGO Softwares

Gestão de barbearias por R$ 99 por empresa/mês. Next.js 16, React 19, TypeScript, Tailwind CSS, Supabase Auth e PostgreSQL. A Central da FIGO gera e concilia as mensalidades pelo Asaas e controla a inadimplência.

## Ambiente local

Requisitos: Node.js 20.9 ou superior e npm.

1. Crie um projeto Supabase dedicado ao BarberApp.
2. Configure `.env.local` conforme `.env.example`. Para execução local, use `NEXT_PUBLIC_APP_URL=http://localhost:3011`. O segredo de integração `BARBER_BRIDGE_SECRET` deve ser o mesmo na Central e no BarberApp.
3. Execute as migrations de `supabase/migrations` na ordem dos nomes no Supabase. Para ferramentas administrativas de banco, copie `.env.migrations.example` para `.env.migrations` e configure a conexão PostgreSQL. Configure o provedor de e-mail, confirmação de conta e a URL de callback `http://localhost:3011/auth/callback` em Authentication > URL Configuration.
4. Na Central, aplique `supabase/migrations/20261222150000_barber_platform.sql` e configure `BARBER_APP_URL=http://127.0.0.1:3011` e `BARBER_BRIDGE_SECRET`. O `PLATFORM_API_URL` do BarberApp aponta para a Central local (ou publicada).
5. Execute `npm ci` e `npm run dev -- --port 3011`.

## Ativação

Na Central, selecione **BarberApp → Empresas** e cadastre a empresa com CNPJ, e-mail do responsável e identificador. A assinatura é registrada com gateway Asaas e mensalidade de R$ 99, com possibilidade de gratuidade pelo proprietário da Central. Gere o link de ativação e entregue-o ao responsável. O link é válido por sete dias e só vincula a conta com o e-mail confirmado correspondente. A equipe cria contas confirmadas em `/cadastro`; o proprietário concede acesso em Equipe. O usuário pode ter acesso a mais de uma barbearia, selecionando a empresa em `/app`.

A página pública de serviços fica em `/<identificador>` (o endereço `/s/<identificador>` continua disponível) e o painel em `/app/<identificador>`. O cliente pode consultar horários, criar uma conta, reservar serviços e acompanhar pacotes mensais. O painel interno cria agendamentos, registra atendimentos, configura horários individuais, gerencia a fidelidade e confirma pagamentos de pacotes recebidos na barbearia. O Asaas é usado para a mensalidade do SaaS pela Central.

## Validações

`npm test` executa as migrations em PostgreSQL local em memória e verifica vínculos de duas empresas, convites, isolamento de dados, sobreposição de horários e bloqueio financeiro.

### E-mail de confirmação

No Supabase do BarberApp, abra **Authentication → Email Templates → Confirm signup** e configure o assunto `BarberApp | Confirme seu e-mail`. Use [confirmation.html](supabase/templates/confirmation.html) como corpo. O mesmo modelo adapta o texto para clientes, equipe e proprietários. Mantenha `{{ .ConfirmationURL }}` no botão e autorize o callback de produção em **Authentication → URL Configuration**. O e-mail inicial para donos de barbearia cadastrados pelo site da FIGO usa o Resend do figosite e tem seu próprio modelo.

`npm run lint`, `npm run build`.


## Publicação

Defina os domínios da Central e do BarberApp nas variáveis correspondentes dos dois projetos. Configure as seis variáveis de aplicação de `.env.example` e as URLs de callback de autenticação. A conexão PostgreSQL de migrations não precisa estar no deploy. Use o mesmo segredo de integração nos ambientes correspondentes. Configure Asaas e webhook na Central e valide primeiro uma assinatura de teste, cobrança, confirmação, bloqueio e reativação. O site FIGO possui uma página de apresentação do produto. A ativação inicial é administrada pela Central.

## Recuperação de senha e lembretes

O fluxo de recuperação usa o callback `/auth/callback` do Supabase. Autorize o domínio de produção para esse callback e use o link de recuperação padrão do provedor.

Os lembretes são enviados para contas com e-mail confirmado na véspera da reserva, às 9h, com uma segunda janela às 16h, no horário de Fortaleza. Configure `CRON_SECRET`, `RESEND_API_KEY` e `RESEND_FROM_EMAIL` no ambiente de produção da Vercel. A consulta seleciona até 100 reservas por execução.
