# Reglamentos oficiales de tempo: WDSF y WDC

Fecha de consulta: 2026-12-23. Unidad original: **compases por minuto** (bars/min). Las pulsaciones por minuto son un cálculo nuestro, no un dato del reglamento.

## Qué usa la app

**WDSF 2026 y WDC (junio de 2025), siempre los dos juntos.** Así lo decidió la persona que usa la app, sabiendo que podían quedar desactualizados.

- La edición WDSF 2027, vigente desde el 01/01/2027, **no se usa a propósito**. Queda documentada abajo por si cambia la decisión: solo difiere en Rumba y Paso Doble.
- La app muestra el tempo en compases por minuto, la unidad de los reglamentos, redondeado a entero. Los valores están en `src/domain/regulations.ts`.

## Resumen

- **WDSF:** el reglamento 2026 rige hasta el 31/12/2026 y el 2027 desde el 01/01/2027. Ambos PDF oficiales fueron leídos.
- **Cambian solo dos tempi en 2027:** Rumba pasa de 25–27 a **24–26** y Paso Doble de 60–62 a **58–60**.
- **WDC:** valores únicos, no rangos. La última edición localizada es la de junio de 2025, pero **no se pudo leer el PDF**: el sitio rechaza el acceso automatizado (HTTP 403). Los valores salen de extractos de un buscador que indexa ese PDF.
- **Tolerancias:** ninguna en las secciones de tempo leídas (WDSF y WDC AL). En WDC no se pudo comprobar.

Estados usados:

- **Verificado**: leído en el PDF oficial.
- **Indirecto**: extracto de buscador del PDF oficial, sin leer el documento.

## Compás y conversión a pulsaciones

Las secciones de tempo de WDSF y WDC AL no indican el compás de los bailes. Tampoco aparece en los extractos de WDC. Los pulsos por compás de abajo provienen de una **fuente secundaria**: United Ballroom DanceSport Council (UBDC), reglamento 2026, tabla "Dances & Dance Tempi", columna "Beats Per Bar".

| Baile | Pulsos por compás (UBDC) | Observación |
|---|---|---|
| Vals Inglés | 3 | |
| Tango | 4 | También se escribe en 2/4; ver abajo |
| Vals Vienés | 3 | |
| Slow Foxtrot | 4 | |
| Quickstep | 4 | |
| Samba | 2 | Si una pista se cuenta en 4/4, los números cambian |
| Cha-Cha-Cha | 4 | |
| Rumba | 4 | |
| Paso Doble | 2 | |
| Jive | 4 | |

Fórmula: `pulsaciones/min = compases/min × pulsos por compás`.

- Tango a 32 compases/min son 128 pulsaciones/min con 4 pulsos, pero 64 con 2 pulsos.
- Samba a 50 compases/min son 100 pulsaciones/min con 2 pulsos, pero 200 con 4.
- Conviene guardar compases/min como dato canónico y los pulsos por compás aparte.
- La UBDC permite ±4 pulsaciones/min en sus propios eventos. Esa tolerancia **no** es de WDSF ni de WDC.

## WDSF 2026 (vigente hasta el 31/12/2026)

- Documento: *WDSF Competition Rules*, "Status: 1 January 2026", regla **E.3.2** (tempi) y **E.3.1** (duración), pág. 30.
- Vigencia: desde el 01/01/2026, según la página de reglas de WDSF.

| Baile | Compases/min (original) | Pulsaciones/min (calculado) | Estado |
|---|---|---|---|
| Vals Inglés | 28–30 | 84–90 | Verificado |
| Tango | 31–33 | 124–132 | Verificado |
| Vals Vienés | 58–60 | 174–180 | Verificado |
| Slow Foxtrot | 28–30 | 112–120 | Verificado |
| Quickstep | 50–52 | 200–208 | Verificado |
| Samba | 50–52 | 100–104 | Verificado |
| Cha-Cha-Cha | 30–32 | 120–128 | Verificado |
| Rumba | 25–27 | 100–108 | Verificado |
| Paso Doble | 60–62 | 120–124 | Verificado |
| Jive | 42–44 | 168–176 | Verificado |

**Duración (E.3.1), igual en 2026 y 2027:** mínimo 1:30 y máximo 2:00 en todas las rondas, sin excepción para Vals Vienés ni Jive. El Paso Doble se toca al menos hasta el segundo highlight y como máximo hasta el tercero. El Chairperson puede ampliar el máximo si lo considera necesario para juzgar con justicia.

## WDSF 2027 (vigente desde el 01/01/2027)

- Documento: *WDSF Competition Rules*, "Status: 1 January 2027", reglas **E.3.1** y **E.3.2**, pág. 32.
- Contrastado con el PDF oficial de cambios marcados, que muestra los valores viejos y nuevos.

| Baile | Compases/min (original) | Pulsaciones/min (calculado) | Cambio frente a 2026 | Estado |
|---|---|---|---|---|
| Vals Inglés | 28–30 | 84–90 | No | Verificado |
| Tango | 31–33 | 124–132 | No | Verificado |
| Vals Vienés | 58–60 | 174–180 | No | Verificado |
| Slow Foxtrot | 28–30 | 112–120 | No | Verificado |
| Quickstep | 50–52 | 200–208 | No | Verificado |
| Samba | 50–52 | 100–104 | No | Verificado |
| Cha-Cha-Cha | 30–32 | 120–128 | No | Verificado |
| Rumba | **24–26** | 96–104 | **Sí** (antes 25–27) | Verificado |
| Paso Doble | **58–60** | 116–120 | **Sí** (antes 60–62) | Verificado |
| Jive | 42–44 | 168–176 | No | Verificado |

- La regla 2027 **E.3.6** limita el sonido a 90 dB, con un objetivo de unos 85 dB.
- La federación suiza publicó los mismos dos cambios de tempo el 13/07/2026 (fuente secundaria).

**Profesionales WDSF:** la *Operating Policy on Professional DanceSport Supplementary Competition Rules* (vigente desde el 01/01/2025) aplica directamente las WDSF Competition Rules salvo disposición contraria (PD-A.1). No se encontró en ella una tabla de tempi propia.

## WDC (edición de junio de 2025)

- Documento: *WDC Competition Rules*, junio de 2025. Es la edición más reciente localizada; no se confirmó que siga vigente.
- Regla: ítem 2 de "Music Section", según el extracto. **Número exacto sin confirmar.**
- Fecha de vigencia: no confirmada.
- Unidad: el documento escribe "bpm". Un comunicado WDC del 20/08/2014 aclara que "bpm" significa compases por minuto (también visto solo en extracto).

| Baile | Valor original ("bpm" = compases/min) | Pulsaciones/min (calculado) | Estado |
|---|---|---|---|
| Vals Inglés | 28 | 84 | Indirecto |
| Tango | 32 | 128 | Indirecto |
| Vals Vienés | 60 | 180 | Indirecto |
| Slow Foxtrot | 28 | 112 | Indirecto |
| Quickstep | 50 | 200 | Indirecto |
| Samba | 48 | 96 | Indirecto |
| Cha-Cha-Cha | 30 | 120 | Indirecto |
| Rumba | 24 | 96 | Indirecto |
| Paso Doble | 56 | 112 | Indirecto |
| Jive | 42 | 168 | Indirecto |

**Duración (indirecto):** de 1:30 a 2:00 por baile. Vals Vienés, de 1:15 a 1:30. Paso Doble, no menos que hasta el segundo highlight ni más que el tercero, o entre 1:30 y 2:00. Los extractos no son uniformes sobre si la edición 2025 conserva la cláusula del Paso Doble. El documento aclara que los tempi pueden revisarse.

**Profesional y amateur:** no apareció ninguna distinción de tempo en los extractos de las reglas WDC. La WDC Amateur League tiene reglamento propio, que difiere en la Rumba.

## WDC Amateur League

- Documento: *WDC Amateur League Competition Rules*, reglas **7.1** (duración) y **7.2** (tempi).
- Versión: el nombre del archivo dice abril de 2024 y el PDF se creó el 04/04/2024. El texto no declara fecha de vigencia. Es el que enlaza hoy la página oficial de reglas.
- Unidad: la tabla dice solo "Tempi", sin unidad. Se interpreta como compases/min por su magnitud y por coincidir con WDC.

| Baile | Valor original (sin unidad impresa) | Pulsaciones/min (calculado) | Estado |
|---|---|---|---|
| Vals Inglés | 28 | 84 | Verificado |
| Tango | 32 | 128 | Verificado |
| Vals Vienés | 60 | 180 | Verificado |
| Slow Foxtrot | 28 | 112 | Verificado |
| Quickstep | 50 | 200 | Verificado |
| Samba | 48 | 96 | Verificado |
| Cha-Cha-Cha | 30 | 120 | Verificado |
| Rumba | **22** | 88 | Verificado |
| Paso Doble | 56 | 112 | Verificado |
| Jive | 42 | 168 | Verificado |

**Duración (7.1):** de 1:30 a 2:00 en general. Vals Vienés y Jive, de 1:00 a 1:30. Paso Doble, máximo 2 minutos o 132 compases. El Chairman puede ampliar el máximo.

## Dudas abiertas

1. **WDC sin lectura directa.** Alguien debe abrir el PDF en un navegador y confirmar valores, número de regla, duración y vigencia.
2. **Posible edición WDC 2026.** No se encontró ninguna, pero tampoco se pudo revisar el sitio para descartarla.
3. **Rumba en WDC.** Las reglas WDC dan 24 (extracto) y la Amateur League 22 (leído). El comunicado WDC de 2014 también daba 22. No se encontró la explicación.
4. **Compases de los bailes.** Provienen de una fuente secundaria. El Tango es el caso más ambiguo (2/4 o 4/4).

## Fuentes

Oficiales, leídas:

- Página de reglas WDSF: https://www.worlddancesport.org/Rules
- WDSF Competition Rules 2026: https://dancesport.box.com/s/qy5nek5sckojhlauf21e5gj23cmnxdzq
- WDSF Competition Rules 2027: https://dancesport.box.com/s/5m780ghvq1lca6889b4ua7em15gyzfgy
- WDSF Competition Rules 2027, cambios marcados: https://dancesport.box.com/s/to5ixyktcilby8892ff7ot22z8g3l0do
- WDSF Professional DanceSport Supplementary Competition Rules: https://www.worlddancesport.org/Document/1812622904580/PROFESSIONAL-DANCESPORT-SUPPLEMENTARY-COMPETITION-RULES.pdf
- Página de reglas WDC AL: https://www.wdcamateurleague.com/wdc-al-rules-forms/
- WDC AL Competition Rules: https://www.wdcamateurleague.com/wp-content/uploads/2024/04/WDC-AL-competition-rules-April-2024-1.pdf

Oficiales, **no leídas** (solo extractos de buscador):

- WDC Competition Rules, junio de 2025: https://www.wdcdance.com/wp-content/uploads/2025/05/WDC-Competition-Rules-June-2025docx.pdf
- WDC Competition Rules, junio de 2022: https://www.wdcdance.com/wp-content/uploads/2022/06/WDC-Competition-Rules-June-2022.pdf
- Página de reglas WDC, para buscar ediciones nuevas: https://www.wdcdance.com/wdc-competition-rules/
- Comunicado WDC sobre tempi, 20/08/2014: http://wdcdance.com/index.php/news-media/News?news_id=269

Secundarias:

- Federación suiza, 13/07/2026: https://www.dancesport.ch/en/wdsf-jahresmeetings-in-rom/
- UBDC Rules and Regulations 2026: https://static1.squarespace.com/static/66ecfd43b4a2052db5bac44e/t/6983bdc01fb2265797e8dcdc/1770241472738/UNITED+BALLROOM+DANCESPORT+COUNCIL+RULES+AND+REGULATIONS+2026.pdf
