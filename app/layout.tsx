import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { clasesDeFuentes } from "./fuentes";
import { Header, Footer } from "@/components/layout";
import { GinaWidget } from "@/components/gina/GinaWidget";
import { MotionProvider } from "@/components/shared/MotionProvider";
import { ScrollToTop } from "@/components/shared/ScrollToTop";

export const metadata: Metadata = {
  metadataBase: new URL('https://tulugarengalicia.com'),
  title: {
    template: '%s | Tu Lugar en Galicia',
    default: 'Tu Lugar en Galicia',
  },
  description: 'El primer servicio de relocation especializado en Galicia para familias latinoamericanas.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const requestHeaders = await headers()
  const nonce = requestHeaders.get('x-nonce') ?? ''
  // Seteado en middleware.ts para toda ruta /admin/* — el panel interno no
  // muestra el header/footer/widget de Gina del sitio público.
  const isAdminRoute = requestHeaders.get('x-admin-route') === '1'
  return (
    <html
      lang="es"
      className={`${clasesDeFuentes} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col font-[family-name:var(--font-dz-ui)]">
        {/* Anti-flash: ejecuta síncrono antes del primer paint. suppressHydrationWarning porque
            el browser elimina el atributo nonce del DOM después de evaluar el script (seguridad),
            lo que causaría un falso mismatch de hidratación. */}
        {/* Además del anti-flash inicial, escucha los cambios de tema del sistema
            operativo: antes el tema se decidía una sola vez al cargar y no
            reaccionaba hasta recargar la página (auditoría 2026-07-25, M3). La
            preferencia guardada se relee dentro del handler, así una elección
            explícita del usuario siempre gana sobre la del sistema.

            El cambio de tema va SIEMPRE por `t()`, que apaga las transiciones
            mientras conmuta la clase. No es cosmético: si una propiedad
            transicionada toma su valor de una custom property que cambia en
            <html>, Chromium arranca la CSSTransition, no vuelve a resolver el
            var() y la deja en estado `running` para siempre — el valor computado
            queda clavado en el tema anterior. Medido en el preview del
            2026-08-19: 32 elementos congelados al togglear, entre ellos la banda
            del header (texto del nav a 1,14:1) y el panel de Gina, que se queda
            claro sobre claro. Un elemento idéntico SIN transición sigue el
            cambio sin problema; ese contraste es el que identifica la causa.
            Apagar las transiciones durante la conmutación evita que la
            transición llegue a existir, y se restauran acto seguido: el swap de
            tema es instantáneo, todo lo demás sigue animando igual.

            `window.__tlgAplicarTema` existe para que el botón del Header entre
            por esta misma puerta en vez de togglear la clase por su cuenta.
            Ver components/layout/Header.tsx.

            OJO: si se edita este texto hay que recalcular su hash SHA-256 en
            middleware.ts o el CSP lo bloquea. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `(function(){var m=window.matchMedia('(prefers-color-scheme: dark)');var t=function(d){var s=document.createElement('style');s.appendChild(document.createTextNode('*,*::before,*::after{transition:none !important}'));document.head.appendChild(s);void document.body.offsetHeight;document.documentElement.classList.toggle('dark',d);void document.body.offsetHeight;s.remove()};window.__tlgAplicarTema=t;var a=function(){var s=localStorage.getItem('tlg-theme');t(s?s==='dark':m.matches)};a();m.addEventListener('change',a);})();` }} />
        <MotionProvider>
          <ScrollToTop />
          {!isAdminRoute && <Header />}
          {/* Cada página del panel trae su propio <main>: no puede haber uno dentro de otro. */}
          {isAdminRoute ? children : <main id="main-content" className="flex-1">{children}</main>}
          {!isAdminRoute && <Footer />}
          {!isAdminRoute && <GinaWidget />}
        </MotionProvider>
      </body>
    </html>
  );
}
