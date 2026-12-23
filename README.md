# BarberApp | FIGO Softwares

Gestão de barbearias por R$ 99 por empresa/mês. Next.js 15, React 19, TypeScript, Tailwind CSS, Supabase Auth e PostgreSQL. A Central da FIGO gera e concilia as mensalidades pelo Asaas e controla a inadimplência.

## Ambiente local

1. Crie um projeto Supabase dedicado ao BarberApp.
2. Configure `.env.local` conforme `.env.example`. Para execução local, use `NEXT_PUBLIC_APP_URL=http://localhost:3011`. O segredo de integração `BARBER_BRIDGE_SECRET` deve ser o mesmo na Central e no BarberApp.
3. Execute as migrations de `supabase/migrations` na ordem dos nomes no Supabase. Configure o provedor de e-mail, confirmação de conta e a URL de callback `http://localhost:3011/auth/callback` em Authentication > URL Configuration.
4. Na Central, aplique `supabase/migrations/20261222150000_barber_platform.sql` e configure `BARBER_APP_URL=http://127.0.0.1:3011` e `BARBER_BRIDGE_SECRET`. O `PLATFORM_API_URL` do BarberApp aponta para a Central local (ou publicada).
5. Execute `npm install` e `npm run dev -- --port 3011`.

## Ativação

Na Central, selecione **BarberApp → Empresas** e cadastre a empresa com CNPJ, e-mail do responsável e identificador. A assinatura é registrada com gateway Asaas e mensalidade de R$ 99, com possibilidade de gratuidade pelo proprietário da Central. Gere o link de ativação e entregue-o ao responsável. O link é válido por sete dias e só vincula a conta com o e-mail confirmado correspondente. A equipe cria contas confirmadas em `/cadastro`; o proprietário concede acesso em Equipe. O usuário pode ter acesso a mais de uma barbearia, selecionando a empresa em `/app`.

A página pública de serviços fica em `/s/<identificador>` e o painel em `/app/<identificador>`. Os contatos de agendamento seguem pelo WhatsApp configurado pela barbearia. O painel interno cria agendamentos e registra atendimento e pagamento. O Asaas é usado para a mensalidade do SaaS pela Central.

## Validações

`npm test` executa as migrations em PostgreSQL local em memória e verifica vínculos de duas empresas, convites, isolamento de dados, sobreposição de horários e bloqueio financeiro.

`npm run lint`, `npm run build`.

O código inicial legado em MongoDB/Prisma está em `legacy-src` e `prisma`, fora da compilação da aplicação. Não existe migração de dados antigos: caso haja um banco real a importar, é necessário levantar o esquema e os registros desse banco.

## Publicação

Defina os domínios da Central e do BarberApp nas variáveis correspondentes dos dois projetos. Configure as chaves do projeto Supabase dedicado e URLs de callback de autenticação. Use o mesmo segredo de integração nos ambientes correspondentes. Configure Asaas e webhook na Central e valide primeiro uma assinatura de teste, cobrança, confirmação, bloqueio e reativação. O site FIGO possui uma página de apresentação com formulário de interesse. A ativação inicial é administrada pela Central.

