# Sistema de diseño

Interfaz compacta, neutra, con un azul corporativo como único color de acento. Temas claro y oscuro.
Los tokens viven en `app/globals.css` (valores) y `tailwind.config.ts` (clases). Las clases propias
también se declaran en `lib/utils.ts` para que `cn()` sepa cuál sustituye a cuál.

## Tipografía

| Clase | Tamaño | Uso |
|---|---|---|
| `text-3xs` | 10 px | Contadores, teclas, cabeceras de columna muy densas |
| `text-2xs` | 11 px | Metadatos, ayudas, fechas |
| `text-xs` | 12 px | Texto de paneles, controles compactos, pestañas |
| `text-ui` | 13 px | Menús y tarjetas del tablero |
| `text-sm` | 14 px | Texto y filas principales |
| `text-base` | 16 px | Título de pantalla y de diálogo (`font-semibold tracking-tight`) |

No uses tamaños arbitrarios (`text-[11px]`). Los tokens propios fijan solo el tamaño; el interlineado
se hereda.

## Espaciado

Escala de Tailwind (múltiplos de 4 px), más dos nombres para los contenedores compartidos:

| Token | Valor | Uso |
|---|---|---|
| `gutter` | 12 px | Margen lateral de paneles densos y barras de filtros |
| `card` | 16 px | Margen lateral de tarjetas de Ajustes |

## Alturas de control

| Token | Valor | Uso |
|---|---|---|
| `control-sm` | 28 px | Acciones dentro de filas y paneles |
| `control` | 32 px | Control compacto estándar en escritorio |
| `control-lg` | 36 px | Barras de filtros en móvil, `Button size="sm"` |
| `control-xl` | 40 px | Valor por defecto de `Button`, `Input` y `Select` |
| `control-touch` | 44 px | Objetivos táctiles |

Se usan con `h-`, `w-`, `size-` y `min-h-`. Patrón móvil/escritorio: `h-control-lg sm:h-control`.

## Radios

Derivan de `--radius` (8 px): `rounded-sm` 4 px (chips, puntos, teclas), `rounded-md` 6 px (controles
y paneles), `rounded-lg` 8 px (tarjetas y diálogos), `rounded-full` (píldoras). No uses `rounded` a
secas ni valores arbitrarios.

## Color

| Uso | Token |
|---|---|
| Fondo, texto, bordes | `background`, `foreground`, `border`, `muted`, `muted-foreground` |
| Relleno azul (con texto blanco) | `bg-accent` + `text-accent-foreground` |
| Texto e iconos azules | `text-accent` (usa `--accent-text`) |
| Hover y selección | `bg-muted` (nunca azul sólido) |
| Error y borrado | `text-destructive`, `buttonVariants({ variant: 'destructive' })` |
| Aviso | `text-amber-700 dark:text-amber-400` |
| Correcto | `text-emerald-700 dark:text-emerald-400` |

Contraste de `text-accent` (WCAG AA pide 4,5:1 en texto normal), calculado sobre los valores HSL:

| Tema | Fondo | `bg-muted` | `bg-accent-muted` |
|---|---|---|---|
| Claro (`214 95% 44%`) | 5,56 | 5,07 | 4,86 |
| Oscuro (`214 95% 66%`) | 6,69 | 5,65 | 4,58 |

El azul corporativo de los rellenos (`--accent`) no cambia.

## Estados

`components/shared/states.tsx` ofrece `EmptyState`, `Loading` y `ErrorState`.

| Variante | Dónde |
|---|---|
| `page` | Pantalla o panel completo; admite icono, descripción y acción |
| `panel` | Cuerpo centrado de un bloque con título |
| `compact` | Fila de un panel denso (Inicio) |
| `inline` | Solo texto; el margen lo pone quien lo usa |

`PanelEmpty` (Inicio y Agentes) es un atajo sobre `EmptyState`. Las rutas usan `loading.tsx`,
`error.tsx` y `not-found.tsx` de `app/(app)/`. Los mensajes de cmdk (`CommandEmpty`) y los avisos
efímeros (`toast`) siguen su propio componente.

## Componentes

- Controles: `components/ui/`. Antes de crear uno, reutiliza.
- Filtros excluyentes: `Segmented`. Barras de filtros: `PageToolbar`.
- Pestañas: botones `rounded-md text-xs`; la activa con `bg-muted font-medium`.
- Ajustes: `SettingsSection`, `SettingsCard`, `Row`.
- Borrados: siempre con confirmación y botón destructivo.

## Movimiento y accesibilidad

Transiciones de 150 ms en color, borde y opacidad; los botones se hunden ligeramente al pulsar.
`prefers-reduced-motion` anula animaciones y transiciones (`globals.css`). El foco visible es global;
dentro de contenedores con desplazamiento usa `ring-inset`. Todo botón de solo icono lleva
`aria-label`.

## Migración

La normalización es progresiva: tipografía y radios ya usan tokens; las alturas, en botones, campos y
selectores. Pestañas, filas y otros elementos con altura propia se migran al tocarlos, sin forzar los
diseños compactos.
