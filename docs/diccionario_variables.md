# Diccionario de variables (exportación)

Reglas generales: celda vacía = dato faltante u omitido (**nunca** se sustituye por 0 ni por estimaciones). Horas en America/Monterrey. `participant_code` = P001…; en exportación seudonimizada el personal aparece como E01, E02… La pestaña `Diccionario_variables` del Excel contiene esta misma información.

| Pestaña | Variable | Descripción | Valores |
|---|---|---|---|
| Participantes | participant_code, orden_registro, edad, grado, estado | Datos no identificativos | grado 1=Primero, 2=Segundo, 3=Tercero |
| Participantes | autorizacion_participacion / _uso_imagen / _diadema | Estado verificado | Pendiente de verificar · Autorizado · No autorizado · No aplica |
| Participantes (identificada) | nombre_completo | Solo exportación de administración | texto |
| Asistencia | fecha_sesion, estado, hora_llegada, hora_salida, observaciones | Un registro por participante y fecha | Pendiente · Presente · Ausente · Llegada tardía · Retiro anticipado · Participación cancelada |
| Asignaciones_grupos | grupo, vigente, metodo, motivo, asignado_en, reemplazado_en | Historial completo por fecha y dinámica | vigente si/no; metodo manual / propuesta_aleatoria_estratificada |
| Datos_demograficos | edad, grado, genero, grupo, fuente, recopilado_en | Respuesta independiente por fecha | genero: Masculino · Femenino · No binario · Otra identidad · Prefiero no responder · vacío |
| Bitacora_Grupo_A / _B | id_evento, fecha, hora_evento, dinamica, grupo, participantes, n_participantes, colectiva, responsable, bloque_sesion, tema, grado, leccion_actividad, codigo_interaccion, solicitud_conducta_observada, respuesta_personal, resultado, duracion_segundos, reaccion_observable, estado_resolucion, observaciones, posible_desviacion_protocolo, anulado | Un renglón por **evento** | código: CON, TEC, NAV, INS, BLO, RET, AUT, EXT |
| Bitacora_Grupo_B | numero_capsula, objetivo_capsula, duda_planteada, explicacion_proporcionada, capsula_contenia_informacion, explicacion_adicional_necesaria, duracion_explicacion_segundos, contenido_adicional | Campos específicos D1‑BB | Sí · Parcialmente · No · No determinado |
| Interacciones_generales | id_evento, participant_code, … | Formato largo: un renglón por participante involucrado | |
| Seguimiento_individual | eventos_registrados, dudas_conceptuales_CON, problemas_tecnicos_TEC, problemas_navegacion_NAV, dudas_instrucciones_INS, bloqueos_BLO, abandonos_RET, resoluciones_autonomas_AUT, explicaciones_adicionales_EXT | Calculados desde bitácoras (no anuladas) | 0 = cero eventos registrados |
| Seguimiento_individual | ultima_actividad_manual, avance, fuente_avance, calidad_dato, observaciones | Captura manual | fuente: Observación manual · Pendiente de importación · No disponible; calidad: suficiente · dato no disponible · observación insuficiente |
| Incidencias | fecha, hora_inicio, hora_fin, grupo, tipo, participantes_afectados, n_participantes_afectados, actividad_afectada, descripcion, acciones_realizadas, responsable_acciones, tiempo_perdido_min, altero_condicion_experimental, estado, seguimiento, resolucion, registrado_por | D1‑I | tipo: Conectividad · Dispositivo · Plataforma · Interrupción · Desviación del protocolo · Retiro voluntario · Otro; estado: Pendiente · Resuelto · Escalado a coordinación |
| Cuestionarios_Grupo_A / _B | participant_code, instrumento, numero_pregunta, variable, pregunta, valor_numerico, respuesta, omitida, fecha_respuesta, hora_respuesta, estado_entrega, modalidad | Un renglón por respuesta | 1 Completamente en desacuerdo · 2 En desacuerdo · 3 De acuerdo · 4 Completamente de acuerdo |
| Cuestionarios | variable | q1_contenido_claro, q2_actividades_comprension, q3_plataforma_intuitiva, q4_ritmo_propio, q5a_sin_instructor (A), q5b_acompanamiento_instructor (B), q6_mas_dificil, q7_necesidad_ayuda | |
| Resumenes_comprension | tema, grado, resumen_original, revision_administrativa, nota_revision, hora_inicio, hora_entrega, tiempo_empleado_segundos, estado_entrega, modalidad_captura | Original inmutable; revisión separada | modalidad: digital · transcripcion_papel |
| Resúmenes ciegos | codigo_ciego, tema, grado, resumen | Sin P‑código, grupo ni tiempos | llave en archivo aparte |
