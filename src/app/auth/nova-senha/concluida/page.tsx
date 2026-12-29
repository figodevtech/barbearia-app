import Link from "next/link"

export default function PasswordUpdated(){
 return <main className="mx-auto grid min-h-screen max-w-md content-center p-6">
  <section className="panel grid gap-4">
   <h1 className="text-xl font-bold">Senha atualizada</h1>
   <p>Use a nova senha para entrar. Para voltar ao agendamento, abra o link da sua barbearia.</p>
   <Link href="/login" className="button w-fit">Acessar painel</Link>
  </section>
 </main>
}
