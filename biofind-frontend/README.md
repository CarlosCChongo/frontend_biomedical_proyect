# Biofind

Frontend de consulta técnica posventa de equipos médicos. Spring Security autentica el acceso institucional y Vue consulta la sesión para mostrar Inicio. La demostración usa una sesión en memoria.

## Desarrollo local

Usa la versión de Node declarada en `package.json`. Desde `biofind-frontend/`, ejecuta estos comandos en PowerShell.

```powershell
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1
```

Abre `/acceso` en la URL local que muestra Vite. Selecciona **Entrar a la demostración** para probar Inicio con datos ficticios. Cerrar sesión o recargar descarta la sesión demo. El acceso institucional requiere el backend en ejecución.

```powershell
npm.cmd run test:unit -- --run
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1
```

El build genera `dist/`. El enlace de acceso institucional está disponible en el build. El botón demo y el inicio de sesión demo se habilitan únicamente en el entorno de desarrollo. `vite preview` permite probar el build en local.

## Controles incluidos

| Control                                | Implementación                                                                                                                                                                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sesión demo                            | Solo guarda un indicador en memoria. El flujo carece de campos para credenciales, cookies y almacenamiento persistente.                                                                                                             |
| Sesión institucional                   | Spring controla la cookie de sesión. Vue guarda la respuesta de sesión y el token CSRF en memoria mientras muestra Inicio.                                                                                                          |
| Rutas                                  | Inicio muestra información de cuenta después de confirmar la sesión con Spring, o usa datos ficticios en modo demo. Los destinos son rutas internas fijas.                                                                          |
| Recursos de la interfaz                | Scripts y estilos se sirven desde el mismo origen. Las plantillas de Vue usan interpolación para el texto.                                                                                                                          |
| Cabeceras en la vista previa del build | CSP con recursos permitidos por tipo y sin scripts ni estilos en línea, protección contra enmarcado, `nosniff`, política de referencia y bloqueo de cámara, micrófono y geolocalización. La configuración está en `vite.config.ts`. |
| Teclado                                | Botones nativos, indicador de foco visible y foco en el título después de navegar.                                                                                                                                                  |

## Integración con Spring Security

1. Arranca PostgreSQL en Docker y ejecuta **Consulta técnica (local)** desde el proyecto backend. Spring debe responder en `http://127.0.0.1:8080`.
2. Desde la URL de Vite, abre `/acceso` y selecciona **Continuar al acceso institucional**. La navegación abre `/login?origen=vue` en el mismo origen. El proxy de Vite reenvía a Spring `/login`, `/logout`, `/seguridad/**`, `/plantilla-seguridad/**`, `/admin/**` y `/api/sesion`. Mantén el mismo host durante todo el flujo.
3. Entra con tu cuenta local y completa MFA y cualquier paso obligatorio. Spring vuelve a `/`. Comprueba que Inicio muestra el nombre y los roles y que siguen visibles tras recargar.
4. Selecciona **Cerrar sesión**. Spring responde `204` y Vue vuelve a `/acceso`. Si abres Inicio de nuevo, la consulta de sesión recibe `401` y Vue vuelve a Acceso.

Vue consulta `GET /api/sesion` con `Accept: application/json` al abrir Inicio. Un `401` lleva a Acceso. Una respuesta inesperada o un fallo de red deja visible la opción de volver a consultar. Vue envía el token CSRF de la consulta vigente en `POST /logout`. Si Spring rechaza el cierre, Vue vuelve a consultar la sesión antes de ofrecer otro intento. La entrada directa a `/login` conserva el flujo del panel de Spring en `/admin`.

En local, el backend debe tener habilitada la integración SPA. Una consulta anónima a `/api/sesion` responde `401` con el código `SESION_REQUERIDA`. Si devuelve `403`, comprueba que esté corriendo una versión del backend que incluya el contrato y que esté habilitada la propiedad `plantilla.seguridad.panel.integracion-spa`.

- En producción, enrutar las rutas de Spring, incluida `/api/tech-docs/extracciones`, antes del fallback de Vue, bajo el mismo origen HTTPS. Configurar en el servidor de despliegue las cabeceras de `vite.config.ts` y HSTS donde termine HTTPS. Aplicar `Cache-Control: no-store` a las respuestas con datos sensibles.
- Usar una cookie de sesión del servidor con `HttpOnly`, `Secure` y una política `SameSite` explícita. Verificar la rotación de sesión, los tiempos de expiración, la invalidación al salir, el límite de intentos y la autorización en cada operación protegida.
- Verificar la protección CSRF de las operaciones que cambian estado, incluido el cierre de sesión.
- Probar el acceso real, la recuperación y MFA con teclado y tecnologías de asistencia. Verificar los controles de autenticación, sesiones y autorización de extremo a extremo antes de declarar conformidad con OWASP ASVS.

Referencias de verificación. [OWASP ASVS 5.0](https://owasp.org/projects/asvs) · [OWASP sobre sesiones](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) · [OWASP sobre CSP](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html) · [Spring Security sobre CSRF](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Extracción de documentos técnicos

Entra con una cuenta institucional con MFA y rol `EDITOR` o `VALIDADOR`. En la barra de navegación, selecciona **Extracción**. Elige un PDF de hasta 8 MiB, declara la familia y confirma que tienes autorización para enviarlo a un servicio externo de IA.

**Extraer datos** envía el PDF a Spring y muestra el resultado para revisión humana. La versión 4.0.0 agrupa la revisión en **Instalación**, **Información del equipo** y **Adicionales**. Las versiones 2.0.0 y 3.0.0 se muestran como una lista de campos. **Copiar JSON** copia el cuerpo original de la respuesta sin transformar sus valores.

Después de un `200`, la aplicación bloquea ese contenido aunque cambie el nombre del archivo o se vuelva a la pantalla. Puedes seleccionar otro PDF. El control vive en memoria y se reinicia al recargar la aplicación. El archivo, la confirmación, el resultado y el token CSRF se descartan al salir de la pantalla o recargar.

`src/views/ExtractionView.vue` compone controles y paneles reutilizables de `src/components/ui/`. Su store en `src/features/extraction/extractionStore.ts` controla permisos, formulario, validaciones y respuestas. El transporte y la interpretación del contrato viven junto al store. Las pruebas de frontend simulan Spring y usan PDFs ficticios.
