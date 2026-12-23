import {Suspense} from "react"
import {Progress} from "./progress"
﻿import type { Metadata } from "next"
import "./globals.css"
export const metadata:Metadata={title:"BarberApp | FIGO",description:"Agenda, atendimento e gestão da sua barbearia"}
export default function Layout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body suppressHydrationWarning><Suspense fallback={null}><Progress/></Suspense>{children}</body></html>}
