# spec-archaeologist

[English](README.en.md) · **Español**

> Llegas a un equipo. Te entregan un sistema que no conoces, sin especificación y construido en buena
> parte por agentes. La misión: migrar su frontend de React a Angular **sin romper nada**.

`spec-archaeologist` reduce la **deuda cognitiva** del recién llegado. Funciona en **Claude Code** y en
**GitHub Copilot** con las mismas skills, agentes y hooks:

1. **Entender antes de tocar.** Mapa de módulos, glosario, catálogo de reglas de negocio con evidencia
   `archivo:línea` y nivel de confianza, diagramas UML trazables a esas reglas, y un cuestionario
   para medir cuánto entiendes antes y después.
2. **Migrar sin romper.** Antes de cada módulo, qué reglas toca; después, una matriz
   regla → React → Angular → prueba, y hooks que bloquean el cierre si una regla se rompe.
3. **Medir el costo.** Tokens y USD por fase, subagente y modelo en Claude Code, y premium requests
   en Copilot, para compararlos.

## Instalación

En la raíz de tu proyecto:

```bash
# Claude Code
npx spec-archaeologist init --tool claude --reference apps/web-react --output docs/archaeology --target apps/web-angular

# GitHub Copilot (CLI, VS Code o la app)
npx spec-archaeologist init --tool copilot --reference apps/web-react --output docs/archaeology --target apps/web-angular
```

- `--reference`: código original, de **solo lectura** (los hooks lo garantizan).
- `--output`: dónde quedan mapa, reglas, UML y documentos.
- `--target`: dónde vivirá el código migrado.
- `--language`: idioma de los documentos generados para personas (`en` por defecto; `es` para español).

Todo queda en `.spec-archaeologist.json`. Opciones: `npx spec-archaeologist --help`.

> El paquete aún no está publicado en npm. Mientras tanto: `npm pack` en este repositorio y, en tu
> proyecto, `npx --package=<ruta>/spec-archaeologist-0.1.0.tgz spec-archaeologist init ...`.

En Claude Code también se puede instalar como plugin, sin npm:

```
/plugin marketplace add mvergaracid/spec-archaeologist
/plugin install spec-archaeologist@spec-archaeologist
```

## Uso

Abre tu herramienta en el proyecto y pide el onboarding: `/onboarding` o *"soy nuevo en este proyecto,
ayúdame a entenderlo antes de migrarlo"*. Se puede ir módulo por módulo: `/onboarding MODULES=tasks`.

Con las reglas verificadas, migra un módulo: `/migrate tasks`. El flujo escribe una prueba por regla
contra el original, planifica, implementa y verifica la matriz de trazabilidad.

## Cómo funciona

| Pieza | Modelo | Función |
|---|---|---|
| `cartographer` | Haiku | Mapa de módulos y glosario |
| `archaeologist` | Sonnet | Reglas explícitas e implícitas con evidencia |
| `verifier` | Opus | Revisión crítica de reglas y de módulos migrados |
| `diagrammer` | Sonnet | UML en Mermaid (clases, estados, secuencia), siempre con líneas rectas |
| `rule-tester` | Sonnet | Una prueba por regla, escrita y ejecutada primero contra el original |
| `migration-planner` | Opus | Plan de migración paso a paso, con cada regla ubicada |
| `migration-implementer` | Haiku | Implementa los pasos del plan en el destino |
| Hooks | — | Referencia de solo lectura, validación de salidas y trazabilidad, evidencia obligatoria, registro de costos |

Una regla solo sale del alcance de la migración (`out_of_scope`) con una decisión registrada del usuario;
un agente puede proponerlo, no decidirlo.

Para ver cuánto lleva gastado (Claude Code): `npx spec-archaeologist costs`.

## Caso de estudio
[Atomic CRM](https://github.com/marmelab/atomic-crm) (MIT, React 19 + Supabase), migrado a Angular.
Por qué este caso: [docs/02-eleccion-del-caso.html](docs/02-eleccion-del-caso.html).

**Repositorio del caso:** [mvergaracid/atomic-crm-migration](https://github.com/mvergaracid/atomic-crm-migration) (rama `angular-migration`), con el código migrado, las reglas, las pruebas, los informes y las métricas de costo.

El caso se trabaja **como lo haría cualquier usuario**: en un repositorio aparte (Atomic CRM clonado en
el commit `3db4d5b`) donde el plugin se instaló con `npx`:

```bash
git clone https://github.com/marmelab/atomic-crm atomic-crm-migration
cd atomic-crm-migration && git checkout -b angular-migration 3db4d5b
npx spec-archaeologist init --tool claude --reference src,supabase --output archaeology --target apps/angular --language es
HUSKY=0 npm install && npx supabase start && npx vite   # requiere Docker
```

Cada fase se mide con `scripts/measure.sh`, separando el costo de **desarrollo** (probar y corregir el
plugin) del de **medición** (la ejecución que se publica).

## Desarrollo

```bash
npm test                          # hooks (Claude Code y Copilot), instalador y costos
npm pack                          # paquete para probar con npx en otro repositorio
claude --plugin-dir ./plugin      # plugin sin npm
```

## Documentación
Está en HTML: abre [docs/index.html](docs/index.html) en el navegador.

- [01 · Análisis: deuda cognitiva y agentes](docs/01-analisis.html)
- [02 · Elección del caso](docs/02-eleccion-del-caso.html)
- [03 · Plan](docs/03-plan.html)
- [04 · Bitácora](docs/04-bitacora.html)

## Estado
v0.1: plugin, instalador para Claude Code y Copilot, comando de costos y 23 pruebas automáticas.
Resultados del caso de estudio (detalle en la [bitácora](docs/04-bitacora.html)):

| Módulo | Reglas | Onboarding | Migración |
|---|---|---|---|
| tasks | 21 | hecho | 21/21 reglas preservadas |
| deals | 88 | hecho | 83/83 en alcance preservadas (5 del modo demo, fuera de alcance por decisión del usuario) |
| contacts | 73 | hecho | pendiente |

Las pruebas por regla encontraron un bug real en el original: al fusionar contactos, los deals conservan
el contacto eliminado (la Edge Function compara `bigint[]` que llegan como texto con un número).

**TODO:** un CLI que ejecute el onboarding por sí mismo con el Claude Agent SDK, para CI.

## Licencia
MIT. Atomic CRM es © Marmelab, MIT.
