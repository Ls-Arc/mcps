# PRD — Roadmap de persistencia posterior a JSON file-first

## Contexto

La fase actual mantiene un enfoque **local JSON file-first** incluso cuando importa colecciones desde Hoppscotch Cloud/shared workspace por PAT. Esta decisión reduce complejidad, evita inventar contratos remotos y mantiene diffs simples para agentes y Git.

Desde esta iteración también existe un workflow seguro de **drafts locales + export granular**: los requests pueden marcarse como draft, asociarse a un destino deseado de publicación y exportarse para importación MANUAL posterior en la app de Hoppscotch. Esto cubre una necesidad real sin inventar endpoints remotos de escritura. Además, ahora existe un export nativo separado para generar colecciones importables por Hoppscotch sin reemplazar el formato interno del proyecto.

## Problema a resolver en una fase futura

El archivo JSON funciona bien como fuente de verdad local, pero tiene límites claros:

- concurrencia multi-proceso limitada;
- consultas y filtros más caros a medida que crece el dataset;
- reemplazos de colecciones completos en lugar de operaciones más granulares;
- metadata remota y auditoría con poca capacidad de consulta;
- publicación remota automática todavía no confirmada por falta de API write verificada;
- potencial necesidad futura de environments, snapshots e historial de sync.

## Objetivo futuro

Agregar una capa de persistencia basada en SQLite o una DB ligera equivalente SIN romper el enfoque agent-friendly ni la simplicidad del modelo actual.

En paralelo, una fase futura separada deberá evaluar **publicación remota controlada** a Hoppscotch Cloud sólo cuando existan endpoints oficiales de escritura confirmados y documentados. El export nativo manual actual debe entenderse como puente de compatibilidad, NO como sustituto de una futura publicación remota oficial.

## No objetivos de la fase futura inicial

- convertir Hoppscotch Cloud en fuente de verdad;
- inventar endpoints de escritura o automatismos no soportados por la API real;
- implementar sync bidireccional completa de entrada;
- listar workspaces remotos sin endpoints oficiales confirmados;
- introducir una dependencia operativa pesada tipo Postgres para una primera iteración local.

## Requisitos funcionales futuros

1. Mantener compatibilidad con el modelo lógico actual de colección/request.
2. Soportar migración desde `data/hoppscotch-data.json` hacia SQLite.
3. Permitir índices y consultas eficientes por:
   - collection id;
   - remote id;
   - folder path;
   - method;
   - URL/text search simple.
4. Registrar metadata remota e historial de importación.
5. Preservar exportación simple a JSON para backup/intercambio.
6. Mantener el workflow actual de drafts/export manual aunque más adelante exista publish remoto opcional.

## Propuesta de arquitectura

- `storage/json-store.ts` sigue como implementación baseline.
- agregar una abstracción de repository/storage con contrato mínimo.
- crear una implementación `sqlite-store.ts` detrás del mismo contrato.
- permitir selección por config/env, manteniendo JSON como default inicial.

## Fases sugeridas

### Fase 1

- introducir interfaz de storage;
- adaptar `JsonHoppscotchStore` al contrato;
- definir esquema SQLite.

### Fase 2

- implementar `SQLiteHoppscotchStore`;
- migración/import inicial desde JSON;
- validación de compatibilidad de tools MCP existentes.

### Fase 3

- agregar auditoría de imports remotos;
- preparar terreno para environments y futuras reconciliaciones.

### Fase 4

- verificar documentación/API oficial de write en Hoppscotch Cloud;
- si existe soporte real, diseñar publish remoto explícito, opt-in y auditable;
- mantener fallback manual por export cuando no sea posible o seguro usar write remoto.

## Criterios de aceptación para esa fase futura

- el servidor puede arrancar con backend JSON o SQLite;
- las tools existentes siguen funcionando sin cambios de contrato MCP;
- el cambio de backend no exige build distinta ni dependencias operativas complejas;
- la documentación explica tradeoffs, migración y rollback.
