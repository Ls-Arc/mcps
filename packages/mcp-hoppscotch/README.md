# mcp-hoppscotch

MCP local por **stdio** para gestionar colecciones y requests estilo Hoppscotch con persistencia **file-first** en JSON.

## Estado actual del proyecto

Hoy el proyecto ya resuelve este flujo:

- un agente de backend puede crear endpoints y registrar sus requests en el MCP;
- un agente de frontend puede consultar esas requests locales para integraciones posteriores;
- las requests viven en un formato local portable, no atado a Hoppscotch como fuente de verdad;
- el MCP puede importar una colección real desde Hoppscotch Cloud/shared workspace por `collectionId` + PAT;
- el MCP puede marcar requests como drafts locales y exportarlos de forma granular para publicación MANUAL posterior en Hoppscotch;
- el proyecto carga variables desde `.env` usando soporte nativo de Node, sin `dotenv`.

En otras palabras: **Hoppscotch quedó como adaptador de entrada/salida, no como base de datos principal**.

## Qué hace

Este servidor expone herramientas MCP para:

- crear colecciones;
- listar colecciones;
- crear requests;
- actualizar requests;
- obtener un request;
- listar requests;
- buscar requests;
- importar una colección remota read-only desde Hoppscotch Cloud/shared workspace por ID explícito;
- exportar una colección a un JSON local;
- marcar requests como draft;
- listar drafts;
- configurar destino de publicación manual;
- exportar un request individual o un bundle de drafts para workflow interno;
- exportar un request individual o un bundle de drafts a formato nativo importable por Hoppscotch.

## Decisión de formato

Este proyecto ahora soporta DOS familias de export:

1. **Export interno** (`export_request`, `export_draft_bundle`): formato propio, estable y orientado a agentes.
2. **Export nativo Hoppscotch** (`export_request_hoppscotch`, `export_draft_bundle_hoppscotch`): JSON listo para import manual en la app.

El formato interno sigue siendo el default de workflow porque:

1. reduce complejidad accidental;
2. facilita diffs legibles en Git;
3. hace más predecible la actualización parcial de requests;
4. evita depender de detalles de export/import que pueden cambiar.

Cuando necesitas probar en la app real de Hoppscotch, usa los nuevos exports nativos. Esos archivos escriben un JSON top-level con `HoppCollection[]`, colección nativa `v: 11` y request REST nativo `v: "17"`.

## UX recomendada para import manual en Hoppscotch

Hay una limitación REAL que condiciona el flujo: **el import desde archivo en Hoppscotch crea una colección nueva; no mergea dentro de una colección existente**.

Por eso el flujo recomendado ahora es:

1. exportar con `export_request_hoppscotch` o `export_draft_bundle_hoppscotch`;
2. dejar que el MCP genere por default una colección temporal llamada `manual-import`;
3. importar ese archivo en Hoppscotch;
4. mover manualmente los requests a su colección final dentro de la app.

Para reducir fricción, el export nativo ahora sale **plano por defecto** (`flattenFolders: true`). Es decir: todos los requests exportados quedan en la raíz de `manual-import`, sin recrear carpetas intermedias.

Sólo conviene desactivar `flattenFolders` cuando realmente quieres conservar la estructura de carpetas original para revisar contexto o mover bloques completos de requests.

El modelo conserva conceptos cercanos a Hoppscotch:

- colección;
- request;
- carpeta opcional vía `folderPath`;
- headers;
- query params;
- body simple (`none`, `raw`, `json`).

Además ahora soporta metadata opcional de workflow por request:

- `workflow.draft` para controlar si el request está en borrador local;
- `workflow.publish` para guardar el destino deseado de publicación manual (`targetCollectionName`, `targetFolderPath`).

## Estructura de datos

Archivo por defecto: `data/hoppscotch-data.json`

```json
{
  "version": 1,
  "generatedBy": "mcp-hoppscotch",
  "collections": [
    {
      "id": "col_xxx",
      "name": "Mi colección",
      "description": "Opcional",
      "createdAt": "2026-03-28T00:00:00.000Z",
      "updatedAt": "2026-03-28T00:00:00.000Z",
      "requests": [
        {
          "id": "req_xxx",
          "collectionId": "col_xxx",
          "folderPath": ["Auth", "Login"],
          "name": "Create token",
          "method": "POST",
          "url": "https://api.example.com/token",
          "headers": [
            { "name": "content-type", "value": "application/json", "enabled": true }
          ],
          "queryParams": [],
          "body": {
            "mode": "json",
            "contentType": "application/json",
            "text": "{\"email\":\"demo@example.com\"}"
          },
          "notes": "Notas opcionales",
          "workflow": {
            "draft": {
              "enabled": true,
              "notes": "Pendiente validar payload final",
              "updatedAt": "2026-03-28T00:10:00.000Z"
            },
            "publish": {
              "targetCollectionName": "Billing API",
              "targetFolderPath": ["Invoices"],
              "updatedAt": "2026-03-28T00:15:00.000Z"
            }
          },
          "createdAt": "2026-03-28T00:00:00.000Z",
          "updatedAt": "2026-03-28T00:00:00.000Z"
        }
      ]
    }
  ]
}
```

## Requisitos

- Node.js 20+
- npm 10+

## Instalación local

```bash
npm install
```

## Bootstrap rápido

1. Copia la plantilla de variables:

```bash
cp .env.example .env
```

2. Completa al menos tu PAT si vas a usar importación cloud:

```env
HOPPSCOTCH_PAT=tu_pat
```

3. Arranca el MCP:

```bash
npm run start
```

## Ejecución

### Modo local

```bash
npm run start
```

> IMPORTANTE: el servidor usa **stdio**. No imprime respuestas de negocio a stdout; sólo usa stdout para MCP/JSON-RPC.

### Carga nativa de `.env`

El proyecto carga `./.env` de forma **nativa con Node**, sin `dotenv`, antes de arrancar el servidor.

Ejemplo:

```env
HOPPSCOTCH_PAT=tu_pat
HOPPSCOTCH_MCP_DATA_FILE=./data/hoppscotch-data.json
HOPPSCOTCH_MCP_EXPORT_DIR=./exports
```

> Requiere un runtime con `process.loadEnvFile()` disponible. Si tu Node no lo soporta, exporta las variables manualmente antes de ejecutar `npm run start`.

## Variables de entorno

| Variable | Descripción | Default |
|---|---|---|
| `HOPPSCOTCH_MCP_DATA_FILE` | Ruta al datastore JSON principal | `./data/hoppscotch-data.json` |
| `HOPPSCOTCH_MCP_EXPORT_DIR` | Carpeta por defecto para `export_collection`, `export_request`, `export_draft_bundle`, `export_request_hoppscotch` y `export_draft_bundle_hoppscotch` | `./exports` |
| `HOPPSCOTCH_PAT` | Personal Access Token para `import_cloud_collection` si no se pasa en el input | — |

## Herramientas MCP

### `create_collection`

```json
{
  "name": "Billing API",
  "description": "Colección para endpoints de facturación"
}
```

### `list_collections`

```json
{}
```

### `create_request`

```json
{
  "collectionId": "col_123",
  "folderPath": ["Invoices"],
  "name": "List invoices",
  "method": "GET",
  "url": "https://api.example.com/invoices",
  "headers": [
    { "name": "authorization", "value": "Bearer {{token}}", "enabled": true }
  ],
  "queryParams": [
    { "name": "page", "value": "1", "enabled": true }
  ],
  "body": null,
  "notes": "Primer request de ejemplo"
}
```

### `update_request`

```json
{
  "requestId": "req_123",
  "url": "https://api.example.com/invoices?status=open",
  "notes": "Actualizado por el agente"
}
```

Para limpiar la carpeta del request:

```json
{
  "requestId": "req_123",
  "folderPath": null
}
```

### `get_request`

```json
{
  "requestId": "req_123"
}
```

### `list_requests`

```json
{
  "collectionId": "col_123",
  "folderPath": ["Invoices"]
}
```

### `search_requests`

```json
{
  "query": "invoice",
  "collectionId": "col_123"
}
```

Busca sobre `name`, `method`, `url`, `notes`, `folderPath`, headers y query params.

### `mark_request_as_draft`

```json
{
  "requestId": "req_123",
  "draft": true,
  "notes": "Pendiente revisión de auth"
}
```

`draft` default es `true`. También puedes desmarcar:

```json
{
  "requestId": "req_123",
  "draft": false
}
```

### `list_draft_requests`

```json
{
  "collectionId": "col_123",
  "onlyReadyForPublish": true
}
```

Un draft se considera **ready for publish** cuando sigue marcado como draft y ya tiene `targetCollectionName` configurado.

### `set_request_publish_target`

```json
{
  "requestId": "req_123",
  "targetCollectionName": "Billing API Shared",
  "targetFolderPath": ["Invoices", "Drafts"]
}
```

Este tool **NO** publica nada en Hoppscotch Cloud. Sólo guarda metadata local para export/import manual posterior.

### `export_request`

```json
{
  "requestId": "req_123"
}
```

Si no pasas `outputPath`, exporta a `./exports/<collection>--<request>--<requestId>.json`.

El archivo incluye:

- request completo;
- colección y ruta local de origen;
- metadata de draft/publicación;
- indicador `readyForPublish`.

### `export_draft_bundle`

Sin filtros:

```json
{}
```

 Con defaults explícitos:

```json
{
  "collectionId": "col_123",
  "requestIds": ["req_123", "req_456"],
  "onlyReadyForPublish": true
}
```

Si no pasas `outputPath`, exporta a `./exports/draft-bundle-<timestamp>.json`.

### `export_request_hoppscotch`

```json
{
  "requestId": "req_123",
  "collectionName": "manual-import",
  "flattenFolders": true
}
```

Si no pasas `outputPath`, exporta a `./exports/<collection>--<request>--<requestId>--hoppscotch.json`.

Defaults efectivos:

- `collectionName`: `manual-import`
- `flattenFolders`: `true`

El archivo resultante es un JSON con top-level array de colecciones nativas Hoppscotch. Para un request individual, se exporta una sola colección temporal con ese request adentro, lista para import manual.

Si necesitas conservar carpetas, puedes desactivar el flatten:

```json
{
  "requestId": "req_123",
  "flattenFolders": false
}
```

En ese modo se usa `targetFolderPath` con prioridad y, si no existe, se usa `folderPath`.

### `export_draft_bundle_hoppscotch`

Sin filtros:

```json
{}
```

Con filtros:

```json
{
  "collectionName": "manual-import",
  "flattenFolders": true
}
```

Con filtros:

```json
{
  "collectionId": "col_123",
  "requestIds": ["req_123", "req_456"],
  "onlyReadyForPublish": true,
  "collectionName": "manual-import",
  "flattenFolders": true
}
```

Si no pasas `outputPath`, exporta a `./exports/draft-bundle-hoppscotch-<timestamp>.json`.

Defaults efectivos:

- `collectionName`: `manual-import`
- `flattenFolders`: `true`

El archivo resultante es un JSON con top-level array de colecciones nativas Hoppscotch. Por defecto, todos los drafts exportados quedan dentro de una sola colección temporal `manual-import`, pensada para import y reorganización manual posterior en la app.

Si desactivas `flattenFolders`, el export vuelve a reconstruir carpetas usando `targetFolderPath` con prioridad y `folderPath` como fallback.

### `export_collection`

```json
{
  "collectionId": "col_123",
  "outputPath": "./exports/billing-api.json"
}
```

Si no pasas `outputPath`, exporta a `./exports/<slug>-<collectionId>.json`.

### `import_cloud_collection`

Importa una colección remota de Hoppscotch Cloud/shared workspace usando el endpoint REST confirmado de access tokens. La importación es **read-only**: descarga la colección remota, la mapea al modelo local file-first y la guarda como nueva colección local o reemplaza una existente si lo pides explícitamente.

```json
{
  "collectionId": "cln_abc123",
  "targetCollectionName": "Billing API Shared",
  "replaceExisting": false,
  "includeRemoteMetadata": true
}
```

Si no pasas `pat`, el tool resuelve `HOPPSCOTCH_PAT`.

Opciones soportadas:

- `collectionId` requerido;
- `pat` opcional;
- `serverUrl` opcional, default `https://api.hoppscotch.io`;
- `targetCollectionName` opcional para renombrar la colección local importada;
- `replaceExisting` opcional, default `false`;
- `includeRemoteMetadata` opcional, default `true`.

Respuesta esperada:

- colección local creada o reemplazada;
- cantidad de requests importados;
- `remoteCollectionId`;
- `remoteServerUrl`;
- `dataFilePath`.

## Integración real con Hoppscotch Cloud + PAT

Limitaciones REALES, no inventadas:

- hoy sólo se usa `GET https://api.hoppscotch.io/v1/access-tokens/collection/{id}`;
- autenticación sólo por `Authorization: Bearer <PAT>`;
- NO hay CRUD remoto;
- NO hay listing de workspaces, collections ni requests remotos;
- NO se usa el CLI de Hoppscotch como runtime principal;
- la fuente de verdad SIGUE siendo el JSON local file-first;
- el soporte actual cubre importación read-only desde shared workspace REST;
- la publicación hacia Hoppscotch Cloud en esta fase sigue siendo MANUAL vía export granular local;
- `import_cloud_environment` queda como fase futura documentada, no implementada en esta fase.

La colección importada conserva metadata remota útil cuando `includeRemoteMetadata=true`, por ejemplo `remoteId`, `serverUrl`, `resourceType` e `importedAt`.

## Workflow seguro de drafts y publicación MANUAL

Esta fase resuelve el punto REALISTA y seguro hoy:

1. gestionas requests localmente en el JSON;
2. marcas algunos como draft con `mark_request_as_draft`;
3. opcionalmente defines destino manual con `set_request_publish_target`;
4. inspeccionas qué drafts están listos con `list_draft_requests`;
5. exportas un request o varios drafts con `export_request` / `export_draft_bundle` si quieres un artefacto interno, o con `export_request_hoppscotch` / `export_draft_bundle_hoppscotch` si quieres importarlo en la app real;
6. usas el JSON nativo en la app de Hoppscotch para import manual;
7. mueves desde `manual-import` los requests a su colección final dentro de Hoppscotch.

IMPORTANTE: aquí NO hay push automático a Hoppscotch Cloud. Eso sigue pendiente hasta verificar endpoints oficiales de escritura.

## Cómo importar en la app de Hoppscotch

1. Ejecuta `export_request_hoppscotch` o `export_draft_bundle_hoppscotch`.
2. Abre Hoppscotch.
3. Usa la opción de import manual de colecciones desde archivo JSON.
4. Selecciona el archivo generado por el MCP.
5. Hoppscotch creará una colección nueva; por default será `manual-import`.
6. Reubica manualmente los requests en la colección definitiva que quieras mantener.

## Qué preserva el mapeo nativo y qué rellena con defaults

Se preserva:

- nombre de colección configurado en el export nativo (`collectionName`);
- árbol de carpetas sólo cuando `flattenFolders=false` (`targetFolderPath` con prioridad; fallback a `folderPath`);
- nombre, método, URL, headers, query params, body y notas del request.

Se rellena con defaults canónicos para compatibilidad:

- `auth` heredada (`inherit`);
- scripts vacíos (`preRequestScript`, `testScript`);
- variables vacías;
- `responses` vacías;
- descripción vacía cuando no hay un valor local claro.

## Limitaciones del mapeo nativo

- No replica TODO el modelo interno de Hoppscotch; prioriza compatibilidad de import manual.
- No hay publicación remota automática; sólo genera archivos JSON importables.
- `workflow`, metadata remota y otros campos internos NO se exportan completos al formato nativo.
- Si una URL local ya trae query string y además existen `queryParams`, el export nativo mueve los parámetros al array `params` y elimina duplicados exactos.
- Aunque el export use `manual-import`, Hoppscotch sigue creando una colección nueva al importar; el movimiento al destino final sigue siendo manual dentro de la app.

### Ejemplo de flujo

1. Crear o actualizar un request local.
2. Marcarlo como draft:

```json
{
  "requestId": "req_123",
  "draft": true,
  "notes": "Pendiente probar contra staging"
}
```

3. Asignar destino manual:

```json
{
  "requestId": "req_123",
  "targetCollectionName": "Billing API Shared",
  "targetFolderPath": ["Invoices"]
}
```

4. Exportar sólo drafts listos:

```json
{
  "onlyReadyForPublish": true
}
```

5. Importar manualmente el JSON resultante dentro de Hoppscotch según la capacidad disponible en la app.

## Seed incluido

Se incluye `data/hoppscotch-data.json` con una colección mínima (`HTTPBin Examples`) para probar:

- lectura;
- búsqueda;
- exportación.

## Configuración en OpenCode

Verificado contra la documentación de OpenCode para MCP local (`mcp` + `type: "local"` + `command` array).

También dejé un ejemplo listo en:

- `docs/examples/opencode.json`

Ejemplo de `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "hoppscotch": {
      "type": "local",
      "enabled": true,
      "command": [
        "node",
        "--import",
        "tsx",
        "/home/dev-s/projects/mcps/mcp-hoppscotch/src/index.ts"
      ],
      "environment": {
        "HOPPSCOTCH_MCP_DATA_FILE": "/home/dev-s/projects/mcps/mcp-hoppscotch/data/hoppscotch-data.json",
        "HOPPSCOTCH_MCP_EXPORT_DIR": "/home/dev-s/projects/mcps/mcp-hoppscotch/exports",
        "HOPPSCOTCH_PAT": "<tu-pat-opcional>"
      },
      "timeout": 10000
    }
  }
}
```

Alternativa más estable si prefieres no depender de `tsx` global del host:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "hoppscotch": {
      "type": "local",
      "enabled": true,
      "command": [
        "npm",
        "run",
        "start",
        "--prefix",
        "/home/dev-s/projects/mcps/mcp-hoppscotch"
      ]
    }
  }
}
```

## Configuración en VSCode / Cline / hosts MCP similares

Muchos hosts MCP usan una estructura `mcpServers` con `command`, `args` y `env`. Un ejemplo típico:

También dejé un ejemplo listo en:

- `docs/examples/vscode-mcp.json`

```json
{
  "mcpServers": {
    "hoppscotch": {
      "command": "node",
      "args": [
        "--import",
        "tsx",
        "/home/dev-s/projects/mcps/mcp-hoppscotch/src/index.ts"
      ],
       "env": {
         "HOPPSCOTCH_MCP_DATA_FILE": "/home/dev-s/projects/mcps/mcp-hoppscotch/data/hoppscotch-data.json",
         "HOPPSCOTCH_MCP_EXPORT_DIR": "/home/dev-s/projects/mcps/mcp-hoppscotch/exports",
         "HOPPSCOTCH_PAT": "<tu-pat-opcional>"
       }
     }
   }
}
```

Si tu host soporta arrancar con npm:

```json
{
  "mcpServers": {
    "hoppscotch": {
      "command": "npm",
      "args": [
        "run",
        "start",
        "--prefix",
        "/home/dev-s/projects/mcps/mcp-hoppscotch"
      ]
    }
  }
}
```

## Validación recomendada

Sin hacer build final, puedes validar tipos con:

```bash
npm run check
```

## Flujo recomendado de trabajo

### Backend agent

1. crea o actualiza el endpoint;
2. usa `create_request` o `update_request` para registrar la request local;
3. si ya existe una colección en Hoppscotch Cloud, puede usar `import_cloud_collection` para traerla al storage local;
4. opcionalmente exporta con `export_collection`.

### Frontend agent

1. consulta `list_requests`, `search_requests` o `get_request`;
2. identifica método, URL, headers, query params y body esperados;
3. integra formularios, hooks, servicios o componentes con una referencia consistente.

## Qué se hizo en esta fase

- se bootstrapió el proyecto completo en TypeScript + Node;
- se implementó el servidor MCP por stdio;
- se creó un storage JSON local versionable;
- se agregaron tools para crear, consultar, buscar, actualizar e importar/exportar colecciones;
- se implementó importación real desde Hoppscotch Cloud/shared workspace usando PAT;
- se agregó workflow local seguro de drafts + export granular para publicación manual posterior;
- se corrigió el parser para payloads reales donde `request` llega JSON-stringified;
- se agregó carga nativa de `.env` y `.env.example`.

## Qué falta o puede mejorarse

### Siguiente nivel razonable

- implementar `import_cloud_environment`;
- verificar API write oficial antes de diseñar push automático a Cloud;
- agregar tests automatizados del store y del importador cloud;
- agregar refresh controlado de una colección remota ya importada;
- mejorar el mapeo de auth remota a un modelo local más explícito.

### Fase futura ya documentada

- migrar o complementar el storage con SQLite/DB ligera;
- introducir una abstracción formal de repository/store;
- registrar historial de importaciones y auditoría básica.

Esto quedó documentado en:

- `docs/PRD.md`

## Limitaciones y decisiones conscientes

- No hay sincronización automática con el formato oficial de export de Hoppscotch.
- La importación cloud actual depende del payload real expuesto por el endpoint access-token de Hoppscotch; soporta estructuras comunes de folders/requests, pero sigue siendo read-only y explícita por ID.
- La exportación granular de drafts prepara publicación MANUAL; NO ejecuta escritura remota ni promete compatibilidad 1:1 con un endpoint inexistente.
- `folderPath` se modela como arreglo de strings, no como árbol complejo de carpetas.
- La persistencia está optimizada para claridad local y versionado, no para concurrencia multi-proceso intensa.
- `export_collection` exporta una colección individual; el datastore principal sigue siendo el archivo fuente de verdad.
- No se implementó `import_cloud_environment` en esta fase para NO mezclar alcance y mantener el contrato claro.

## Estructura del proyecto

```text
data/
  hoppscotch-data.json
docs/
  PRD.md
  examples/
    opencode.json
    vscode-mcp.json
src/
  config.ts
  cloud-import.ts
  index.ts
  server.ts
  types.ts
  utils.ts
  storage/
    json-store.ts
package.json
README.md
tsconfig.json
```
