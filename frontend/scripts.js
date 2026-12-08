
document.addEventListener("DOMContentLoaded", () => {

    localStorage.removeItem("huellitas_mascotas");

    if (typeof Vue === "undefined") return;
    const { createApp, ref, onMounted } = Vue;
    const API_URL = "https://huellitas-de-amor-3nze.onrender.com/api";
    const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
    const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";
    const STORAGE_SESION_KEY = "huellitas_usuario_activo";

    // ==========================================
    // GESTIÓN CENTRALIZADA DE SESIÓN Y BARRA VISUAL
    // ==========================================
    const obtenerUsuarioSesion = () => {
        try {
            const raw = sessionStorage.getItem(STORAGE_SESION_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed && parsed.id && parsed.correo && parsed.rol) return parsed;
            return null;
        } catch (e) {
            return null;
        }
    };

    const guardarUsuarioSesion = (usuario) => {
        if (!usuario) return;
        sessionStorage.setItem(STORAGE_SESION_KEY, JSON.stringify(usuario));
        renderizarIndicadorSesionHeader();
    };

    const cerrarSesionUsuario = () => {
        sessionStorage.removeItem(STORAGE_SESION_KEY);
        window.location.href = "Paginaprincipal.html#acceso";
    };

    const renderizarIndicadorSesionHeader = () => {
        const navUl = document.querySelector("header nav ul");
        if (!navUl) return;

        const previo = document.getElementById("badge-sesion-activa");
        if (previo) previo.remove();

        const usuario = obtenerUsuarioSesion();
        const linkIngresar = navUl.querySelector('a[href$="#acceso"]');

        if (!usuario) {
            if (linkIngresar && linkIngresar.parentElement) {
                linkIngresar.parentElement.style.display = "";
            }
            return;
        }

        if (linkIngresar && linkIngresar.parentElement) {
            linkIngresar.parentElement.style.display = "none";
        }

        const esCentro = usuario.rol === "centro";
        const icono = esCentro ? "🏥" : "🐾";
        const rolTexto = esCentro ? "Centro veterinario" : "Adoptante";
        const colorFondo = esCentro ? "#e8f5e9" : "#fff3e0";
        const colorTexto = esCentro ? "#1b5e20" : "#e65100";
        const colorBorde = esCentro ? "#a5d6a7" : "#ffcc80";

        const liBadge = document.createElement("li");
        liBadge.id = "badge-sesion-activa";
        liBadge.style.display = "inline-flex";
        liBadge.style.alignItems = "center";
        liBadge.style.gap = "8px";

        const spanPill = document.createElement("span");
        spanPill.style.backgroundColor = colorFondo;
        spanPill.style.color = colorTexto;
        spanPill.style.border = `1px solid ${colorBorde}`;
        spanPill.style.padding = "5px 12px";
        spanPill.style.borderRadius = "999px";
        spanPill.style.fontSize = "0.85rem";
        spanPill.style.fontWeight = "800";
        spanPill.style.display = "inline-flex";
        spanPill.style.alignItems = "center";
        spanPill.style.gap = "5px";
        spanPill.textContent = `${icono} ${rolTexto}: ${usuario.nombre}`;

        const btnSalir = document.createElement("button");
        btnSalir.type = "button";
        btnSalir.textContent = "Salir";
        btnSalir.style.background = "transparent";
        btnSalir.style.border = `1px solid ${colorBorde}`;
        btnSalir.style.color = colorTexto;
        btnSalir.style.borderRadius = "999px";
        btnSalir.style.padding = "4px 10px";
        btnSalir.style.fontSize = "0.8rem";
        btnSalir.style.fontWeight = "700";
        btnSalir.style.cursor = "pointer";
        btnSalir.addEventListener("click", cerrarSesionUsuario);

        liBadge.appendChild(spanPill);
        liBadge.appendChild(btnSalir);
        navUl.appendChild(liBadge);
    };

    renderizarIndicadorSesionHeader();

    const contieneCaracteresProhibidos = (texto) => {
        if (!texto) return false;
        return /[<>+="';*/]/.test(String(texto));
    };

    const FIRMAS_IMAGEN_HEX = [
        "FFD8FF",
        "89504E470D0A1A0A",
        "474946383761",
        "474946383961"
    ];

    const obtenerHexDesdeBase64 = (base64Data, maxBytes = 16) => {
        try {
            const limpio = String(base64Data || "").replace(/\s+/g, "");
            const binario = atob(limpio);
            const limite = Math.min(binario.length, maxBytes);
            let hex = "";
            for (let i = 0; i < limite; i++) {
                hex += binario.charCodeAt(i).toString(16).toUpperCase().padStart(2, "0");
            }
            return hex;
        } catch (e) {
            return "";
        }
    };

    const bufferLengthValidoWebp = (hex) => {
        return hex.length >= 24 && hex.startsWith("52494646") && hex.slice(16, 24) === "57454250";
    };

    const tieneMagicNumberImagenValido = (base64Data) => {
        const hex = obtenerHexDesdeBase64(base64Data, 16);
        if (!hex) return false;

        const coincideFirmaDirecta = FIRMAS_IMAGEN_HEX.some((firma) => hex.startsWith(firma));
        if (coincideFirmaDirecta) return true;

        if (bufferLengthValidoWebp(hex)) return true;

        return false;
    };

    const esImagenSegura = (url) => {
        if (!url || typeof url !== "string") return true;
        const limpia = url.trim();
        if (limpia === "") return true;

        const matchDataUrl = limpia.match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
        if (matchDataUrl) {
            return tieneMagicNumberImagenValido(matchDataUrl[2]);
        }

        if (/^(https?:\/\/|\/|\.\/|\.\.\/)?[a-zA-Z0-9_\-./%?=&]+$/.test(limpia) && !/[<>'"]/.test(limpia)) {
            return true;
        }
        return false;
    };

    const construirEmbedOsm = (lat, lon, delta = 0.015) => {
        const numLat = Number(lat);
        const numLon = Number(lon);
        const minLon = (numLon - delta).toFixed(6);
        const minLat = (numLat - delta).toFixed(6);
        const maxLon = (numLon + delta).toFixed(6);
        const maxLat = (numLat + delta).toFixed(6);
        return `https://www.openstreetmap.org/export/embed.html?bbox=${minLon}%2C${minLat}%2C${maxLon}%2C${maxLat}&layer=mapnik&marker=${numLat.toFixed(6)}%2C${numLon.toFixed(6)}`;
    };

    const interpretarCodigoClima = (codigo) => {
        const num = Number(codigo);
        if (num === 0) return "☀️ Despejado";
        if ([1, 2].includes(num)) return "⛅ Parcialmente nublado";
        if (num === 3) return "☁️ Nublado";
        if ([45, 48].includes(num)) return "🌫️ Neblina";
        if ([51, 53, 55, 56, 57].includes(num)) return "🌦️ Llovizna";
        if ([61, 63, 65, 66, 67, 80, 81, 82].includes(num)) return "🌧️ Lluvia";
        if ([71, 73, 75, 77, 85, 86].includes(num)) return "❄️ Nieve / aguanieve";
        if ([95, 96, 99].includes(num)) return "⛈️ Tormenta eléctrica";
        return "🌤️ Condición variable";
    };

    // ==========================================
    // 1. VUE APP UNIVERSAL: INFO DEL CENTRO
    // ==========================================
    if (document.getElementById("app-centro-info")) {
        createApp({
            setup() {
                const centroInfo = ref({
                    nombreCentro: "Cargando centro...",
                    ubicacion: "Cargando ubicación...",
                    horario: "Cargando horario...",
                    mascotasDisponibles: 0,
                    estadoSistema: "Conectando..."
                });

                const obtenerDatosCentro = async () => {
                    try {
                        const response = await fetch(`${API_URL}/centro-info`);
                        if (!response.ok) throw new Error("Error al conectar con la API");
                        centroInfo.value = await response.json();
                    } catch (error) {
                        console.error("No se pudo conectar con el servidor backend:", error);
                        centroInfo.value.estadoSistema = "Desconectado del servidor";
                    }
                };

                onMounted(() => {
                    obtenerDatosCentro();
                });

                return { centroInfo };
            }
        }).mount("#app-centro-info");
    }

    // ==========================================
    // 2. VUE APP: CATÁLOGO, SOLICITUDES, OPENSTREETMAP Y OPEN-METEO (Adoptantes.html)
    // ==========================================
    if (document.getElementById("app-catalogo")) {
        createApp({
            setup() {
                const usuarioActual = ref(obtenerUsuarioSesion());
                const todasLasMascotas = ref([]);
                const mascotasFiltradas = ref([]);

                const centroInfo = ref({});
                const filtroEspecie = ref("");
                const filtroEdad = ref("");
                const filtroTamano = ref("");
                const filtroCiudad = ref("");
                const alertaCatalogo = ref({ mensaje: "", tipo: "" });

                const mascotaSeleccionada = ref(null);
                const mascotaEditando = ref(null);
                const alertaEdicion = ref({ mensaje: "", tipo: "" });

                const solicitud = ref({
                    nombre: usuarioActual.value ? usuarioActual.value.nombre : "",
                    correo: usuarioActual.value ? usuarioActual.value.correo : "",
                    telefono: "",
                    vivienda: "casa",
                    motivo: ""
                });
                const alertaSolicitud = ref({ mensaje: "", tipo: "" });

                const latInicial = 19.2869;
                const lonInicial = -99.0136;
                const consultaOsm = ref("Tláhuac, Ciudad de México, México");
                const cargandoOsm = ref(false);
                const estadoOsm = ref({ mensaje: "", tipo: "" });
                const datosOsm = ref({
                    displayName: "Tláhuac, Ciudad de México, México",
                    lat: latInicial.toFixed(4),
                    lon: lonInicial.toFixed(4)
                });
                const urlMapaOsmEmbed = ref(construirEmbedOsm(latInicial, lonInicial));
                const urlOpenStreetMapExterna = ref(
                    `https://www.openstreetmap.org/?mlat=${latInicial}&mlon=${lonInicial}#map=14/${latInicial}/${lonInicial}`
                );

                // Estado del microservicio Open-Meteo
                const climaOsm = ref({
                    cargando: false,
                    error: "",
                    temperatura: null,
                    viento: null,
                    descripcion: "Sin consultar"
                });

                const obtenerClimaOsm = async (lat, lon) => {
                    const numLat = Number(lat);
                    const numLon = Number(lon);
                    if (!Number.isFinite(numLat) || !Number.isFinite(numLon)) return;

                    climaOsm.value.cargando = true;
                    climaOsm.value.error = "";

                    try {
                        const params = new URLSearchParams({
                            latitude: numLat.toFixed(6),
                            longitude: numLon.toFixed(6),
                            current: "temperature_2m,weather_code,wind_speed_10m",
                            timezone: "auto"
                        });
                        const response = await fetch(`${OPEN_METEO_URL}?${params.toString()}`);
                        if (!response.ok) throw new Error("Error al consultar Open-Meteo");

                        const data = await response.json();
                        const actual = data.current || {};

                        climaOsm.value = {
                            cargando: false,
                            error: "",
                            temperatura: actual.temperature_2m ?? null,
                            viento: actual.wind_speed_10m ?? null,
                            descripcion: interpretarCodigoClima(actual.weather_code)
                        };
                    } catch (error) {
                        console.error("Error al consultar Open-Meteo:", error);
                        climaOsm.value = {
                            cargando: false,
                            error: "⚠️ No se pudo obtener el clima actual desde Open-Meteo.",
                            temperatura: null,
                            viento: null,
                            descripcion: "No disponible"
                        };
                    }
                };

                const enfocarUbicacionMascotaEnMapa = (mascota) => {
                    if (!mascota) return;
                    const lat = Number(mascota.latitud || latInicial);
                    const lon = Number(mascota.longitud || lonInicial);
                    const etiqueta = mascota.ubicacion || mascota.ciudad || "Ubicación registrada";

                    consultaOsm.value = etiqueta;
                    datosOsm.value = {
                        displayName: etiqueta,
                        lat: lat.toFixed(4),
                        lon: lon.toFixed(4)
                    };
                    urlMapaOsmEmbed.value = construirEmbedOsm(lat, lon);
                    urlOpenStreetMapExterna.value = `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lon.toFixed(6)}#map=15/${lat.toFixed(6)}/${lon.toFixed(6)}`;
                    estadoOsm.value = {
                        mensaje: `📍 Mostrando ubicación de ${mascota.nombre} (${mascota.centro}) en OpenStreetMap.`,
                        tipo: "exito"
                    };
                    obtenerClimaOsm(lat, lon);
                };

                const buscarUbicacionOsm = async () => {
                    const texto = String(consultaOsm.value || "").trim();
                    if (!texto) {
                        estadoOsm.value = { mensaje: "⚠️ Escribe o selecciona una ubicación para consultar en OpenStreetMap.", tipo: "error" };
                        return;
                    }
                    if (contieneCaracteresProhibidos(texto)) {
                        estadoOsm.value = { mensaje: "⚠️ Búsqueda bloqueada: Se detectaron caracteres no permitidos.", tipo: "error" };
                        return;
                    }

                    cargandoOsm.value = true;
                    estadoOsm.value = { mensaje: "", tipo: "" };

                    try {
                        const params = new URLSearchParams({
                            q: texto,
                            format: "json",
                            limit: "1",
                            countrycodes: "mx"
                        });
                        const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
                            headers: { "Accept": "application/json" }
                        });
                        if (!response.ok) throw new Error("Error al consultar Nominatim");

                        const resultados = await response.json();
                        if (!Array.isArray(resultados) || resultados.length === 0) {
                            estadoOsm.value = {
                                mensaje: "⚠️ No se encontraron coordenadas exactas para esa consulta en OpenStreetMap.",
                                tipo: "error"
                            };
                            cargandoOsm.value = false;
                            return;
                        }

                        const lugar = resultados[0];
                        const lat = Number(lugar.lat);
                        const lon = Number(lugar.lon);

                        datosOsm.value = {
                            displayName: lugar.display_name || texto,
                            lat: lat.toFixed(4),
                            lon: lon.toFixed(4)
                        };
                        urlMapaOsmEmbed.value = construirEmbedOsm(lat, lon);
                        urlOpenStreetMapExterna.value = `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lon.toFixed(6)}#map=15/${lat.toFixed(6)}/${lon.toFixed(6)}`;
                        estadoOsm.value = {
                            mensaje: "✅ Ubicación actualizada desde OpenStreetMap (Nominatim).",
                            tipo: "exito"
                        };
                        await obtenerClimaOsm(lat, lon);
                    } catch (error) {
                        console.error("Error al consultar OpenStreetMap:", error);
                        estadoOsm.value = {
                            mensaje: "⚠️ No fue posible consultar la API pública de OpenStreetMap en este momento.",
                            tipo: "error"
                        };
                    } finally {
                        cargandoOsm.value = false;
                    }
                };

                const obtenerDatosCentro = async () => {
                    try {
                        const response = await fetch(`${API_URL}/centro-info`);
                        if (!response.ok) throw new Error("Error al conectar con la API");
                        centroInfo.value = await response.json();
                    } catch (error) {
                        console.error("No se pudo conectar con el servidor backend:", error);
                    }
                };

                const cargarMascotasCatalogo = async () => {
                    try {
                        const response = await fetch(`${API_URL}/mascotas`);
                        const data = await response.json();
                        if (!response.ok || !data.exito) {
                            alertaCatalogo.value = {
                                mensaje: data.mensaje || "⚠️ No se pudieron consultar las mascotas desde el servidor.",
                                tipo: "error"
                            };
                            return;
                        }
                        todasLasMascotas.value = Array.isArray(data.datos) ? data.datos : [];
                        mascotasFiltradas.value = [...todasLasMascotas.value];
                    } catch (error) {
                        console.error("Error al consultar el catálogo en el servidor:", error);
                        alertaCatalogo.value = {
                            mensaje: "⚠️ Error de comunicación al cargar el catálogo desde el servidor backend.",
                            tipo: "error"
                        };
                    }
                };

                const prepararModificacion = (mascota) => {
                    if (!usuarioActual.value || usuarioActual.value.rol !== "centro") {
                        alertaCatalogo.value = {
                            mensaje: "⛔ Solo un Centro Veterinario con sesión activa puede modificar fichas.",
                            tipo: "error"
                        };
                        return;
                    }
                    mascotaEditando.value = { ...mascota };
                    alertaEdicion.value = { mensaje: "", tipo: "" };

                    setTimeout(() => {
                        const seccion = document.getElementById("seccion-modificar");
                        if (seccion) seccion.scrollIntoView({ behavior: "smooth" });
                    }, 100);
                };

                const guardarModificacionMascota = async () => {
                    if (!usuarioActual.value || usuarioActual.value.rol !== "centro") {
                        alertaEdicion.value = { mensaje: "⛔ Sesión de centro no válida.", tipo: "error" };
                        return;
                    }
                    if (!mascotaEditando.value || !mascotaEditando.value.nombre.trim() || !mascotaEditando.value.edad) {
                        alertaEdicion.value = { mensaje: "Por favor, completa los campos obligatorios.", tipo: "error" };
                        return;
                    }

                    const imgLimpia = mascotaEditando.value.imagenUrl ? String(mascotaEditando.value.imagenUrl).trim() : "";

                    if (
                        contieneCaracteresProhibidos(mascotaEditando.value.nombre) ||
                        contieneCaracteresProhibidos(mascotaEditando.value.raza) ||
                        contieneCaracteresProhibidos(mascotaEditando.value.descripcion) ||
                        (imgLimpia && !esImagenSegura(imgLimpia))
                    ) {
                        alertaEdicion.value = {
                            mensaje: "⚠️ Modificación bloqueada: Se detectaron caracteres o firma de imagen no válida.",
                            tipo: "error"
                        };
                        return;
                    }

                    const payload = {
                        ...mascotaEditando.value,
                        centroUsuarioId: usuarioActual.value.id,
                        emoji: mascotaEditando.value.especie === "gato" ? "🐈" : "🐕",
                        imagenUrl: imgLimpia
                    };

                    try {
                        const response = await fetch(`${API_URL}/mascotas/${mascotaEditando.value.id}`, {
                            method: "PUT",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(payload)
                        });

                        const resultado = await response.json();

                        if (!response.ok || !resultado.exito) {
                            alertaEdicion.value = {
                                mensaje: resultado.mensaje || "⚠️ No fue posible actualizar el registro.",
                                tipo: "error"
                            };
                            return;
                        }

                        await cargarMascotasCatalogo();
                        await obtenerDatosCentro();

                        alertaEdicion.value = {
                            mensaje: resultado.mensaje || "¡Ficha modificada y guardada en TiDB!",
                            tipo: "exito"
                        };

                        setTimeout(() => {
                            mascotaEditando.value = null;
                        }, 1500);
                    } catch (error) {
                        console.error("Error al modificar mascota en el servidor:", error);
                        alertaEdicion.value = {
                            mensaje: "⚠️ No se pudo enviar la modificación al servidor backend.",
                            tipo: "error"
                        };
                    }
                };

                const cancelarModificacion = () => {
                    mascotaEditando.value = null;
                };

                const seleccionarMascota = (mascota) => {
                    mascotaSeleccionada.value = mascota;
                    enfocarUbicacionMascotaEnMapa(mascota);

                    if (!usuarioActual.value) {
                        alertaSolicitud.value = {
                            mensaje: "⚠️ Para generar la solicitud de adopción de " + mascota.nombre + ", primero debes iniciar sesión como Usuario Adoptante.",
                            tipo: "error"
                        };
                    } else if (usuarioActual.value.rol !== "adoptante") {
                        alertaSolicitud.value = {
                            mensaje: "⚠️ Has ingresado como Centro Veterinario. Inicia sesión con una cuenta de Adoptante para enviar solicitudes.",
                            tipo: "error"
                        };
                    } else {
                        alertaSolicitud.value = { mensaje: "", tipo: "" };
                        solicitud.value.nombre = usuarioActual.value.nombre;
                        solicitud.value.correo = usuarioActual.value.correo;
                        solicitud.value.motivo = `Hola, me interesa adoptar a ${mascota.nombre} (${mascota.especie}, ${mascota.edad}) del centro ${mascota.centro}.`;
                    }

                    setTimeout(() => {
                        const seccionFicha = document.getElementById("ficha");
                        if (seccionFicha) {
                            seccionFicha.scrollIntoView({ behavior: "smooth" });
                        }
                    }, 100);
                };

                const aplicarFiltros = () => {
                    if (contieneCaracteresProhibidos(filtroCiudad.value) || contieneCaracteresProhibidos(filtroEdad.value)) {
                        alertaCatalogo.value = { mensaje: "⚠️ Búsqueda bloqueada: Se detectaron caracteres no permitidos.", tipo: "error" };
                        return;
                    }
                    alertaCatalogo.value = { mensaje: "", tipo: "" };

                    mascotasFiltradas.value = todasLasMascotas.value.filter(m => {
                        if (filtroEspecie.value && m.especie.toLowerCase() !== filtroEspecie.value.toLowerCase()) return false;
                        if (filtroCiudad.value && filtroCiudad.value.trim() !== "") {
                            const termino = filtroCiudad.value.toLowerCase().trim();
                            const coincideCiudad = (m.ciudad || "").toLowerCase().includes(termino);
                            const coincideUbicacion = (m.ubicacion || "").toLowerCase().includes(termino);
                            const coincideCentro = (m.centro || "").toLowerCase().includes(termino);
                            if (!coincideCiudad && !coincideUbicacion && !coincideCentro) return false;
                        }
                        if (filtroEdad.value && !String(m.edad).toLowerCase().includes(String(filtroEdad.value).toLowerCase())) return false;
                        if (filtroTamano.value && m.tamano.toLowerCase() !== filtroTamano.value.toLowerCase()) return false;
                        return true;
                    });
                };

                const limpiarFiltros = () => {
                    filtroEspecie.value = "";
                    filtroEdad.value = "";
                    filtroTamano.value = "";
                    filtroCiudad.value = "";
                    alertaCatalogo.value = { mensaje: "", tipo: "" };
                    mascotasFiltradas.value = [...todasLasMascotas.value];
                };

                const evaluarVivienda = () => {
                    if (!usuarioActual.value || usuarioActual.value.rol !== "adoptante") return;
                    if (solicitud.value.vivienda === "casa") {
                        alertaSolicitud.value = { mensaje: "🏡 Escenario ideal: Una casa ofrece espacio óptimo para la mascota.", tipo: "exito" };
                    } else {
                        alertaSolicitud.value = { mensaje: "🏢 Escenario condicional: Se recomienda mascota chica o mediana para departamento.", tipo: "error" };
                    }
                };

                const procesarSolicitud = async () => {
                    if (!usuarioActual.value) {
                        alertaSolicitud.value = {
                            mensaje: "🔒 Acción bloqueada: Debes iniciar sesión como Usuario Adoptante antes de enviar una solicitud de adopción.",
                            tipo: "error"
                        };
                        return;
                    }

                    if (usuarioActual.value.rol !== "adoptante") {
                        alertaSolicitud.value = {
                            mensaje: "⚠️ Las cuentas de Centro Veterinario no pueden generar solicitudes de adopción. Inicia sesión como Adoptante.",
                            tipo: "error"
                        };
                        return;
                    }

                    if (!solicitud.value.nombre.trim() || !solicitud.value.correo.trim() || !solicitud.value.telefono.trim() || !solicitud.value.motivo.trim()) {
                        alertaSolicitud.value = { mensaje: "Por favor, completa todos los campos de la solicitud.", tipo: "error" };
                        return;
                    }

                    if (
                        contieneCaracteresProhibidos(solicitud.value.nombre) ||
                        contieneCaracteresProhibidos(solicitud.value.correo) ||
                        contieneCaracteresProhibidos(solicitud.value.telefono) ||
                        contieneCaracteresProhibidos(solicitud.value.motivo)
                    ) {
                        alertaSolicitud.value = { mensaje: "⚠️ Solicitud bloqueada: Se detectaron caracteres no permitidos.", tipo: "error" };
                        return;
                    }

                    const payload = {
                        ...solicitud.value,
                        usuarioAdoptanteId: usuarioActual.value.id,
                        mascotaNombre: mascotaSeleccionada.value ? mascotaSeleccionada.value.nombre : "Sin especificar",
                        mascotaId: mascotaSeleccionada.value ? mascotaSeleccionada.value.id : null
                    };

                    try {
                        const response = await fetch(`${API_URL}/evaluar-solicitud`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(payload)
                        });

                        const resultadoServidor = await response.json();

                        if (!response.ok || !resultadoServidor.exito) {
                            alertaSolicitud.value = { mensaje: resultadoServidor.mensaje, tipo: "error" };
                            return;
                        }

                        alertaSolicitud.value = {
                            mensaje: `${resultadoServidor.mensaje} (${resultadoServidor.detalles.recomendacion})`,
                            tipo: "exito"
                        };

                        solicitud.value = {
                            nombre: usuarioActual.value.nombre,
                            correo: usuarioActual.value.correo,
                            telefono: "",
                            vivienda: "casa",
                            motivo: ""
                        };
                        mascotaSeleccionada.value = null;
                    } catch (error) {
                        console.error("Error al conectar con el servidor:", error);
                        alertaSolicitud.value = { mensaje: "⚠️ No se pudo guardar la solicitud en el servidor backend.", tipo: "error" };
                    }
                };

                const capitalizar = (str) => str ? str.charAt(0).toUpperCase() + str.slice(1) : "";

                onMounted(() => {
                    obtenerDatosCentro();
                    cargarMascotasCatalogo();
                    buscarUbicacionOsm();
                });

                return {
                    usuarioActual,
                    cerrarSesionUsuario,
                    centroInfo,
                    mascotasFiltradas,
                    filtroEspecie,
                    filtroEdad,
                    filtroTamano,
                    filtroCiudad,
                    alertaCatalogo,
                    mascotaSeleccionada,
                    mascotaEditando,
                    alertaEdicion,
                    prepararModificacion,
                    guardarModificacionMascota,
                    cancelarModificacion,
                    seleccionarMascota,
                    aplicarFiltros,
                    limpiarFiltros,
                    solicitud,
                    alertaSolicitud,
                    evaluarVivienda,
                    procesarSolicitud,
                    consultaOsm,
                    cargandoOsm,
                    estadoOsm,
                    datosOsm,
                    climaOsm,
                    urlMapaOsmEmbed,
                    urlOpenStreetMapExterna,
                    buscarUbicacionOsm,
                    capitalizar
                };
            }
        }).mount("#app-catalogo");
    }

    // ==========================================
    // 3. VUE APP: AUTENTICACIÓN (Paginaprincipal.html)
    // ==========================================
    if (document.getElementById("app-auth")) {
        createApp({
            setup() {
                const centroInfo = ref({});
                const usuarioActual = ref(obtenerUsuarioSesion());

                const loginCorreo = ref("");
                const loginPass = ref("");
                const cargandoLogin = ref(false);
                const alertaLogin = ref({ mensaje: "", tipo: "" });

                const regNombre = ref("");
                const regCorreo = ref("");
                const regPass = ref("");
                const regRol = ref("adoptante");
                const alertaReg = ref({ mensaje: "", tipo: "" });

                const obtenerDatosCentro = async () => {
                    try {
                        const response = await fetch(`${API_URL}/centro-info`);
                        if (!response.ok) throw new Error("Error al conectar con la API");
                        centroInfo.value = await response.json();
                    } catch (error) {
                        console.error("No se pudo conectar con el servidor backend:", error);
                    }
                };

                const redirigirPorRol = (rol) => {
                    if (rol === "centro") {
                        window.location.href = "Centros.html";
                    } else {
                        window.location.href = "Adoptantes.html";
                    }
                };

                const procesarLogin = async () => {
                    if (!loginCorreo.value || !loginPass.value) {
                        alertaLogin.value = { mensaje: "Por favor, completa todos los campos.", tipo: "error" };
                        return;
                    }
                    if (contieneCaracteresProhibidos(loginCorreo.value)) {
                        alertaLogin.value = { mensaje: "⚠️ Acción bloqueada: Se detectaron caracteres no permitidos.", tipo: "error" };
                        return;
                    }

                    cargandoLogin.value = true;
                    alertaLogin.value = { mensaje: "", tipo: "" };

                    try {
                        const response = await fetch(`${API_URL}/login`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                correo: loginCorreo.value,
                                password: loginPass.value
                            })
                        });
                        const data = await response.json();

                        if (!response.ok || !data.exito) {
                            alertaLogin.value = { mensaje: data.mensaje || "Error al iniciar sesión.", tipo: "error" };
                            cargandoLogin.value = false;
                            return;
                        }

                        guardarUsuarioSesion(data.usuario);
                        usuarioActual.value = data.usuario;
                        alertaLogin.value = { mensaje: data.mensaje, tipo: "exito" };

                        setTimeout(() => {
                            redirigirPorRol(data.usuario.rol);
                        }, 1300);
                    } catch (error) {
                        console.error("Error al conectar con el servidor:", error);
                        alertaLogin.value = { mensaje: "⚠️ No se pudo conectar con el servidor backend.", tipo: "error" };
                        cargandoLogin.value = false;
                    }
                };

                const procesarRegistro = async () => {
                    if (!regNombre.value || !regCorreo.value || !regPass.value) {
                        alertaReg.value = { mensaje: "Todos los campos de registro son obligatorios.", tipo: "error" };
                        return;
                    }
                    if (contieneCaracteresProhibidos(regNombre.value) || contieneCaracteresProhibidos(regCorreo.value)) {
                        alertaReg.value = { mensaje: "⚠️ Registro bloqueado: Se detectaron caracteres no permitidos.", tipo: "error" };
                        return;
                    }
                    if (regPass.value.length < 8) {
                        alertaReg.value = { mensaje: "La contraseña debe tener al menos 8 caracteres.", tipo: "error" };
                        return;
                    }

                    alertaReg.value = { mensaje: "", tipo: "" };

                    try {
                        const response = await fetch(`${API_URL}/registro`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                nombre: regNombre.value,
                                correo: regCorreo.value,
                                password: regPass.value,
                                rol: regRol.value
                            })
                        });
                        const data = await response.json();

                        if (!response.ok || !data.exito) {
                            alertaReg.value = { mensaje: data.mensaje || "Error al registrar cuenta.", tipo: "error" };
                            return;
                        }

                        guardarUsuarioSesion(data.usuario);
                        usuarioActual.value = data.usuario;
                        alertaReg.value = { mensaje: data.mensaje, tipo: "exito" };

                        regNombre.value = "";
                        regCorreo.value = "";
                        regPass.value = "";

                        setTimeout(() => {
                            redirigirPorRol(data.usuario.rol);
                        }, 1300);
                    } catch (error) {
                        console.error("Error al conectar con el servidor:", error);
                        alertaReg.value = { mensaje: "⚠️ No se pudo guardar el usuario en el servidor backend.", tipo: "error" };
                    }
                };

                onMounted(() => {
                    obtenerDatosCentro();
                });

                return {
                    centroInfo,
                    usuarioActual,
                    cerrarSesionUsuario,
                    loginCorreo, loginPass, cargandoLogin, alertaLogin,
                    regNombre, regCorreo, regPass, regRol, alertaReg,
                    procesarLogin, procesarRegistro
                };
            }
        }).mount("#app-auth");
    }

    // ==========================================
    // 4. VUE APP: PANEL DE CENTROS (Centros.html)
    // ==========================================
    if (document.getElementById("app-centro")) {
        createApp({
            setup() {
                const usuarioActual = ref(obtenerUsuarioSesion());
                const listaMascotas = ref([]);
                const listaSolicitudes = ref([]);
                const analisisServidor = ref(null);

                const centroInfo = ref({});
                const nuevaMascota = ref({
                    nombre: "",
                    especie: "perro",
                    raza: "",
                    edad: "0 - 3 meses",
                    tamano: "mediano",
                    estado: "disponible",
                    descripcion: "",
                    imagenUrl: "",
                    ubicacion: "Tláhuac, Ciudad de México, México",
                    latitud: 19.2869,
                    longitud: -99.0136
                });

                const consultaOsmCentro = ref("Tláhuac, Ciudad de México, México");
                const cargandoOsmCentro = ref(false);
                const estadoOsmCentro = ref({ mensaje: "", tipo: "" });
                const urlMapaOsmCentroEmbed = ref(construirEmbedOsm(19.2869, -99.0136));

                const buscarUbicacionOsmCentro = async () => {
                    const texto = String(consultaOsmCentro.value || "").trim();
                    if (!texto) {
                        estadoOsmCentro.value = { mensaje: "⚠️ Escribe o selecciona la dirección o colonia del centro.", tipo: "error" };
                        return;
                    }
                    if (contieneCaracteresProhibidos(texto)) {
                        estadoOsmCentro.value = { mensaje: "⚠️ Búsqueda bloqueada: Se detectaron caracteres no permitidos.", tipo: "error" };
                        return;
                    }

                    cargandoOsmCentro.value = true;
                    estadoOsmCentro.value = { mensaje: "", tipo: "" };

                    try {
                        const params = new URLSearchParams({
                            q: texto,
                            format: "json",
                            limit: "1",
                            countrycodes: "mx"
                        });
                        const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
                            headers: { "Accept": "application/json" }
                        });
                        if (!response.ok) throw new Error("Error al consultar Nominatim");

                        const resultados = await response.json();
                        if (!Array.isArray(resultados) || resultados.length === 0) {
                            estadoOsmCentro.value = {
                                mensaje: "⚠️ No se encontraron coordenadas en OpenStreetMap para esa dirección.",
                                tipo: "error"
                            };
                            cargandoOsmCentro.value = false;
                            return;
                        }

                        const lugar = resultados[0];
                        const lat = Number(lugar.lat);
                        const lon = Number(lugar.lon);

                        nuevaMascota.value.ubicacion = lugar.display_name || texto;
                        nuevaMascota.value.latitud = Number(lat.toFixed(6));
                        nuevaMascota.value.longitud = Number(lon.toFixed(6));
                        urlMapaOsmCentroEmbed.value = construirEmbedOsm(lat, lon);

                        estadoOsmCentro.value = {
                            mensaje: `✅ Ubicación generada en OpenStreetMap: ${nuevaMascota.value.ubicacion} (Lat: ${nuevaMascota.value.latitud}, Lon: ${nuevaMascota.value.longitud})`,
                            tipo: "exito"
                        };
                    } catch (error) {
                        console.error("Error al consultar OpenStreetMap:", error);
                        estadoOsmCentro.value = {
                            mensaje: "⚠️ No se pudo consultar OpenStreetMap en este momento.",
                            tipo: "error"
                        };
                    } finally {
                        cargandoOsmCentro.value = false;
                    }
                };

                const alertaCentro = ref({ mensaje: "", tipo: "" });
                const mascotaAEliminar = ref(null);

                const obtenerDatosCentro = async () => {
                    try {
                        const response = await fetch(`${API_URL}/centro-info`);
                        if (!response.ok) throw new Error("Error al conectar con la API");
                        centroInfo.value = await response.json();
                    } catch (error) {
                        console.error("No se pudo conectar con el servidor backend:", error);
                    }
                };

                const obtenerMascotasServidor = async () => {
                    if (!usuarioActual.value || usuarioActual.value.rol !== "centro") {
                        listaMascotas.value = [];
                        return;
                    }

                    try {
                        const response = await fetch(`${API_URL}/mascotas?centroUsuarioId=${encodeURIComponent(usuarioActual.value.id)}`);
                        const data = await response.json();
                        if (!response.ok || !data.exito) {
                            alertaCentro.value = {
                                mensaje: data.mensaje || "⚠️ No se pudieron consultar las mascotas de tu centro.",
                                tipo: "error"
                            };
                            return;
                        }
                        listaMascotas.value = Array.isArray(data.datos) ? data.datos : [];
                    } catch (error) {
                        console.error("Error al obtener mascotas del centro:", error);
                        alertaCentro.value = {
                            mensaje: "⚠️ No se pudo conectar con el servidor backend para consultar tus mascotas.",
                            tipo: "error"
                        };
                    }
                };

                const obtenerSolicitudes = async () => {
                    if (!usuarioActual.value || usuarioActual.value.rol !== "centro") {
                        listaSolicitudes.value = [];
                        return;
                    }

                    try {
                        const response = await fetch(`${API_URL}/solicitudes?centroUsuarioId=${encodeURIComponent(usuarioActual.value.id)}`);
                        if (!response.ok) throw new Error("Error al obtener solicitudes");
                        const data = await response.json();
                        listaSolicitudes.value = data.solicitudes || [];
                    } catch (error) {
                        console.error("No se pudo conectar con el endpoint de solicitudes:", error);
                    }
                };

                const ejecutarAnalisisColeccion = async () => {
                    try {
                        const response = await fetch(`${API_URL}/mascotas-estadisticas/analisis`);
                        const data = await response.json();
                        if (response.ok && data.exito) {
                            analisisServidor.value = data.analisisServidor;
                            alertaCentro.value = { mensaje: "¡Análisis de colección procesado con éxito en el servidor!", tipo: "exito" };
                        } else {
                            alertaCentro.value = { mensaje: data.mensaje || "Error al procesar análisis.", tipo: "error" };
                        }
                    } catch (error) {
                        console.error("Error al procesar análisis de colección:", error);
                        alertaCentro.value = { mensaje: "Error al conectar con el servidor para el análisis.", tipo: "error" };
                    }
                };

                const procesarArchivoImagen = (event) => {
                    const archivo = event.target.files[0];
                    if (!archivo) {
                        nuevaMascota.value.imagenUrl = "";
                        return;
                    }

                    if (!archivo.type.startsWith("image/")) {
                        alertaCentro.value = { mensaje: "⚠️ Por favor selecciona un archivo de imagen válido.", tipo: "error" };
                        nuevaMascota.value.imagenUrl = "";
                        event.target.value = "";
                        return;
                    }

                    if (archivo.size > 2 * 1024 * 1024) {
                        alertaCentro.value = { mensaje: "⚠️ La imagen supera los 2 MB. Elige una más ligera.", tipo: "error" };
                        nuevaMascota.value.imagenUrl = "";
                        event.target.value = "";
                        return;
                    }

                    const lector = new FileReader();
                    lector.onload = (e) => {
                        const dataUrl = String(e.target.result || "");
                        const partes = dataUrl.split(",");

                        if (partes.length !== 2 || !tieneMagicNumberImagenValido(partes[1]) || !esImagenSegura(dataUrl)) {
                            alertaCentro.value = {
                                mensaje: "⚠️ Archivo rechazado: La firma hexadecimal (Magic Number) no corresponde a una imagen real (JPEG, PNG o GIF).",
                                tipo: "error"
                            };
                            nuevaMascota.value.imagenUrl = "";
                            event.target.value = "";
                            return;
                        }

                        nuevaMascota.value.imagenUrl = dataUrl;
                        alertaCentro.value = { mensaje: "Imagen validada mediante firma hexadecimal (Magic Number).", tipo: "exito" };
                    };
                    lector.readAsDataURL(archivo);
                };

                const publicarMascota = async () => {
                    if (!usuarioActual.value || usuarioActual.value.rol !== "centro") {
                        alertaCentro.value = {
                            mensaje: "⛔ Solo los Centros Veterinarios con sesión activa pueden publicar nuevas mascotas.",
                            tipo: "error"
                        };
                        return;
                    }

                    if (!nuevaMascota.value.nombre.trim() || !nuevaMascota.value.raza.trim() || !nuevaMascota.value.edad) {
                        alertaCentro.value = { mensaje: "Por favor, completa los campos obligatorios.", tipo: "error" };
                        return;
                    }

                    const imgLimpia = nuevaMascota.value.imagenUrl ? String(nuevaMascota.value.imagenUrl).trim() : "";

                    if (
                        contieneCaracteresProhibidos(nuevaMascota.value.nombre) ||
                        contieneCaracteresProhibidos(nuevaMascota.value.raza) ||
                        contieneCaracteresProhibidos(nuevaMascota.value.descripcion) ||
                        (imgLimpia && !esImagenSegura(imgLimpia))
                    ) {
                        alertaCentro.value = {
                            mensaje: "⚠️ Publicación bloqueada: Los campos o la firma hexadecimal de la imagen no son válidos.",
                            tipo: "error"
                        };
                        return;
                    }

                    const payload = {
                        ...nuevaMascota.value,
                        centroUsuarioId: usuarioActual.value.id,
                        imagenUrl: imgLimpia
                    };

                    try {
                        const response = await fetch(`${API_URL}/mascotas`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(payload)
                        });

                        const resultadoServidor = await response.json();

                        if (!response.ok || !resultadoServidor.exito) {
                            alertaCentro.value = {
                                mensaje: resultadoServidor.mensaje || "⚠️ No se pudo registrar la mascota.",
                                tipo: "error"
                            };
                            return;
                        }

                        await obtenerMascotasServidor();
                        await obtenerDatosCentro();

                        alertaCentro.value = { mensaje: resultadoServidor.mensaje, tipo: "exito" };
                        nuevaMascota.value = {
                            nombre: "",
                            especie: "perro",
                            raza: "",
                            edad: "0 - 3 meses",
                            tamano: "mediano",
                            estado: "disponible",
                            descripcion: "",
                            imagenUrl: "",
                            ubicacion: nuevaMascota.value.ubicacion,
                            latitud: nuevaMascota.value.latitud,
                            longitud: nuevaMascota.value.longitud
                        };

                        const inputArchivo = document.getElementById("centro-archivo");
                        if (inputArchivo) inputArchivo.value = "";
                    } catch (error) {
                        console.error("Error al conectar con el servidor:", error);
                        alertaCentro.value = { mensaje: "⚠️ No se pudo registrar la mascota en el servidor backend.", tipo: "error" };
                    }
                };

                const pedirConfirmacionEliminar = (mascota) => {
                    mascotaAEliminar.value = mascota;
                };

                const cancelarEliminacion = () => {
                    mascotaAEliminar.value = null;
                };

                const ejecutarEliminacion = async () => {
                    if (!mascotaAEliminar.value || !usuarioActual.value || usuarioActual.value.rol !== "centro") return;
                    const idEliminar = mascotaAEliminar.value.id;

                    try {
                        const response = await fetch(`${API_URL}/mascotas/${idEliminar}?centroUsuarioId=${encodeURIComponent(usuarioActual.value.id)}`, {
                            method: "DELETE"
                        });
                        const resultado = await response.json();

                        if (!response.ok || !resultado.exito) {
                            alertaCentro.value = {
                                mensaje: resultado.mensaje || "⚠️ No fue posible eliminar la mascota.",
                                tipo: "error"
                            };
                        } else {
                            await obtenerMascotasServidor();
                            await obtenerDatosCentro();
                            alertaCentro.value = { mensaje: resultado.mensaje, tipo: "exito" };
                        }
                    } catch (error) {
                        console.error("Error al eliminar mascota en el servidor:", error);
                        alertaCentro.value = {
                            mensaje: "⚠️ Error de comunicación al intentar eliminar la mascota en el servidor.",
                            tipo: "error"
                        };
                    } finally {
                        mascotaAEliminar.value = null;
                    }
                };

                const capitalizar = (str) => str ? str.charAt(0).toUpperCase() + str.slice(1) : "";

                onMounted(() => {
                    obtenerDatosCentro();
                    obtenerMascotasServidor();
                    obtenerSolicitudes();
                });

                return {
                    usuarioActual,
                    cerrarSesionUsuario,
                    centroInfo,
                    listaMascotas,
                    listaSolicitudes,
                    analisisServidor,
                    nuevaMascota,
                    consultaOsmCentro,
                    cargandoOsmCentro,
                    estadoOsmCentro,
                    urlMapaOsmCentroEmbed,
                    buscarUbicacionOsmCentro,
                    alertaCentro,
                    mascotaAEliminar,
                    obtenerSolicitudes,
                    ejecutarAnalisisColeccion,
                    procesarArchivoImagen,
                    publicarMascota,
                    pedirConfirmacionEliminar,
                    cancelarEliminacion,
                    ejecutarEliminacion,
                    capitalizar
                };
            }
        }).mount("#app-centro");
    }
});