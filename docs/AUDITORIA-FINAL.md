# Pendientes para la auditoría final

## Código HTTP 200 en fichas inexistentes

**Estado:** posible, sin verificar en ejecución.

`app/(app)/loading.tsx` envuelve las pantallas en un límite de Suspense. Next.js empieza a enviar la
respuesta con código 200 antes de que la página termine; si después llama a `notFound()`, se pinta
`not-found.tsx` con `<meta name="robots" content="noindex">`, pero el código ya no puede ser 404.

**Rutas afectadas:** `/projects/[id]`, `/agents/[id]` y `/runs/[id]`, con un id que no existe.
La API (`app/api/`) no se ve afectada.

**Cómo comprobarlo:** con la aplicación compilada y una sesión iniciada, abrir una ficha inexistente
y mirar el código de la petición del documento en las herramientas del navegador (carga directa, no
navegación interna).

**Impacto:** la pantalla se ve igual. Importa a monitorización, registros o clientes que se guíen por
el código. La aplicación está tras inicio de sesión, así que el SEO no cuenta.

**Opciones, a decidir:**

1. Aceptarlo.
2. Eliminar `app/(app)/loading.tsx` (se pierde el indicador de carga entre pantallas).
3. Mover `loading.tsx` a las rutas que no usan `notFound()`, de modo que no cubra las fichas.

Por ahora `loading.tsx` se mantiene.

## Otros puntos a revisar

- **Sin compilar ni probar:** los cambios visuales de la 0.3.0 (Ajustes, pulido y tokens) necesitan
  `npm run build`, pruebas y repaso en ambos temas y en móvil.
- **`tailwind-merge` 3 con Tailwind 3:** la versión 3 de la librería está pensada para Tailwind 4.
  Conviene comprobar que `cn()` resuelve bien las clases, incluidos los tokens propios.
- **Texto blanco sobre azul en tema oscuro:** 3,55:1 (contadores, botón de crear, día seleccionado del
  calendario). En claro es 4,51:1 y cumple.
