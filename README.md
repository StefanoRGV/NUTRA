# Nutra

**Nutra 2.1 «Constancia»**

Nutra es una aplicación web para registrar comidas, calorías y macronutrientes. El diario reúne tus objetivos diarios y el seguimiento de agua y peso en una interfaz pensada para celulares.

## Qué puedes hacer

- Registrar alimentos por comida, editar porciones y crear alimentos personalizados.
- Consultar productos por código de barras mediante Open Food Facts.
- Guardar recetas en el diario, planificar comidas y generar una lista de compras.
- Revisar el historial de calorías y peso, ajustar objetivos y exportar o importar tus registros en JSON.

El código se puede consultar públicamente. Cada instalación guarda sus cuentas y registros en una base SQLite propia o en PostgreSQL/Supabase mediante `DATABASE_URL`. El registro requiere un correo autorizado, un código de invitación y un CAPTCHA de Cloudflare Turnstile.

## Inicio local

Necesitas **Node.js 24 o superior**. El proyecto usa módulos integrados de Node.js.

1. Copia `.env.example` como `.env`. En PowerShell, puedes ejecutar `Copy-Item .env.example .env` si todavía no tienes el archivo.
2. Configura `ALLOWED_EMAILS` con tu correo. Puedes autorizar varios separándolos por comas.
3. Genera un código de invitación con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` y guárdalo en `REGISTRATION_CODE`.
4. Crea un widget de [Cloudflare Turnstile](https://dash.cloudflare.com/) para el hostname de `APP_ORIGIN`. Guarda sus claves en `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY`.
5. Ejecuta `npm start` y abre [Nutra](http://127.0.0.1:4173). En Windows también puedes abrir `Iniciar-Nutra.cmd`.

Usa el código de invitación al crear tu cuenta. La aplicación bloquea el acceso mientras falte configurar Turnstile.

## Estructura

| Ruta | Contenido |
|---|---|
| `server.cjs` | Servidor HTTP, API, autenticación y almacenamiento |
| `dist/` | HTML, CSS, JavaScript y recursos que sirve el backend |
| `src/` | Validación de datos del servidor |
| `tests/` | Pruebas de seguridad, cliente y catálogo |
| `.env.example` | Plantilla de configuración con valores de ejemplo |

Ejecuta `npm test` para verificar autenticación, aislamiento de cuentas, validación de datos, controles de seguridad, medidas del cliente y rutas estáticas. Las pruebas usan un verificador CAPTCHA simulado y bases temporales.

## Datos y despliegue

SQLite se guarda en `data/` por defecto. Puedes indicar otra ruta mediante `DATA_DIR`. Guarda `.env`, tus bases y las exportaciones personales fuera del repositorio. Para respaldar SQLite, usa su mecanismo de copia de seguridad o detén el servidor antes de copiar la carpeta de datos.

El despliegue actual requiere un servidor Node.js con almacenamiento persistente y un proxy HTTPS que preserve `Host`. Configura `NODE_ENV=production`, establece `APP_ORIGIN` con la URL pública exacta y autoriza el nuevo hostname en Turnstile. Para Vercel, usa los pasos de Supabase que se indican abajo.

El backend protege las contraseñas con scrypt, verifica Turnstile en el servidor y aplica protección CSRF y límites de solicitudes. Para publicar una instancia, protege también el disco y sus copias de seguridad.

## Vercel y Supabase

1. En Supabase, abre **Connect → Transaction pooler** y completa la contraseña en la cadena. Si tiene caracteres reservados, codifica la contraseña para la URL.
2. Ejecuta `npm install`. Luego migra tu cuenta desde PowerShell usando el bloque siguiente. El script crea el esquema privado y evita sobrescribir cuentas existentes.
3. En Vercel Hobby, importa el repositorio con Node.js 24 y la raíz del repositorio como **Root Directory**. `vercel.json` selecciona **Other**, desactiva el comando de compilación y envía las rutas a `api/index.mjs`, que ejecuta `server.cjs`. Configura `DATABASE_URL`, `ALLOWED_EMAILS`, `REGISTRATION_CODE`, `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` en Production.
4. Nutra usa `VERCEL_PROJECT_PRODUCTION_URL` si `APP_ORIGIN` está vacío. Si Vercel no expone esa variable, configura `APP_ORIGIN` con la URL HTTPS exacta y vuelve a desplegar. Agrega el hostname a Turnstile y prueba iniciar sesión y guardar un alimento desde el celular.

```powershell
$dbSecret = Read-Host 'Pega la cadena privada de Supabase' -AsSecureString
try {
    $env:DATABASE_URL = [System.Net.NetworkCredential]::new('', $dbSecret).Password
    node scripts/migrate-sqlite.cjs 'D:\app-registro-calorias\data\nutra.sqlite' 'tu-correo@example.com'
} finally {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
    $dbSecret.Dispose()
}
```

La migración lee SQLite en modo de solo lectura. Copia la cuenta seleccionada y sus registros. El primer acceso en la nube crea una sesión nueva.

La carpeta `public/` se mantiene vacía: el servidor entrega los archivos de `dist/` y sus cabeceras. El paquete de la función incluye el catálogo y el certificado de Supabase. No selecciones `dist/` como Root Directory: dejaría fuera el servidor y su configuración.

Si aparece el `404 NOT_FOUND` de Vercel sin registros de ejecución, revisa que el despliegue incluya `vercel.json` y la función `api/index.mjs`. **Ready** confirma que terminó el despliegue, no que las rutas funcionen. Al llegar una solicitud a la función, Runtime Logs mostrará `Nutra: función Node.js inicializada.` o un error de configuración. Los accesos que no llegan a la función se investigan en Request Logs/CDN Requests.

Si cambias el proyecto o dominio de Vercel, configura `APP_ORIGIN` con la nueva URL HTTPS y autoriza su hostname en Turnstile. Las variables de un proyecto anterior no se copian por modificar el repositorio.

## Catálogo y porciones

El catálogo incluye 124 alimentos y 24 recetas. Los alimentos nuevos indican su preparación y la referencia de composición por 100 g. Los valores del catálogo original se conservan como aproximaciones. Los productos por código de barras se consultan en Open Food Facts.

- Los platos caseros calculan sus valores a partir de los ingredientes y de un peso final estimado. Una fracción de la receta se registra como una sola entrada en el diario.
- Las medidas de referencia muestran su equivalencia aproximada en gramos. En `Mis medidas`, escribe el peso de una unidad de tu vaso, taza, cuchara o puñado. El agua se registra en mililitros.
- Los planes guardan IDs de recetas. La API reconoce los seis índices de la versión anterior y los convierte al leer o guardar un plan.

Ejecuta `npm run test:catalog` para verificar referencias, medidas, compatibilidad de planes y guardado con recarga.

## Comprobación de la interfaz

`npm test` verifica la API, las rutas y la lógica de los registros. `npm run test:browser` recorre la interfaz real en Chromium: registro y edición de alimentos, recetas, plan, compras, peso, objetivos, agua, recarga y cierre de sesión. También simula una respuesta HTML de error y un guardado lento, y comprueba el ancho de las pantallas a 325, 390 y 768 píxeles.

Para ejecutar la prueba de navegador, instala las herramientas de prueba con `npm install --no-save --package-lock=false playwright` y `npx playwright install chromium`. Si Playwright ya está instalado en otra carpeta, puedes indicar su ruta con `NUTRA_PLAYWRIGHT`. La prueba usa una cuenta ficticia y SQLite temporal; no utiliza credenciales ni datos de producción. Las solicitudes del navegador pasan por el manejador real del servidor dentro del proceso, sin depender de puertos locales. Esta prueba no comprueba la conexión real a Supabase ni sustituye la prueba final en un iPhone.

La URL configurada en `APP_ORIGIN` se normaliza para aceptar una barra final sin rechazar los guardados. El dominio configurado debe seguir coincidiendo con el dominio que uses para abrir Nutra.
