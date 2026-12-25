/**
 * Plantillas de rutina de fase 1 del piloto (Veranda y CDMX), para que la app las tenga aunque
 * no haya señal en el primer arranque.
 *
 * GENERADO por scripts/importar-catalogo.ts (npm run rutinas:importar) a partir de
 * routines/catalogo.csv y routines/campos/R-XX.json. No lo edites a mano.
 */
import type { Plantilla } from './tipos.ts'

export const PLANTILLAS_FASE_1: readonly Plantilla[] = [
  {
    "codigo": "R-01",
    "version": 2,
    "vigente": true,
    "nombre": "Bitácora diaria de reproductoras",
    "modulo": "reproductora",
    "centros": [
      "VER",
      "VCZ",
      "TET"
    ],
    "frecuencia": {
      "tipo": "diaria",
      "momento": "Cierre del día"
    },
    "frecuenciaTexto": "Diaria · Cierre del día",
    "por": "parvada",
    "quienCaptura": "Personal de campo",
    "rolesCaptura": [
      "campo",
      "responsable_centro"
    ],
    "campos": [
      {
        "id": "parvada",
        "etiqueta": "Caseta o parvada",
        "tipo": "parvada",
        "obligatorio": true,
        "paso": "Aves",
        "ayuda": "La app la llena con la parvada de la tarea."
      },
      {
        "id": "hembras_presentes",
        "etiqueta": "Hembras presentes",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "max": 20000,
        "obligatorio": true,
        "paso": "Aves"
      },
      {
        "id": "machos_presentes",
        "etiqueta": "Machos presentes",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "max": 5000,
        "obligatorio": true,
        "paso": "Aves"
      },
      {
        "id": "mortalidad_hembras",
        "etiqueta": "Hembras muertas",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "obligatorio": true,
        "paso": "Mortalidad"
      },
      {
        "id": "mortalidad_machos",
        "etiqueta": "Machos muertos",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "obligatorio": true,
        "paso": "Mortalidad"
      },
      {
        "id": "alimento_tipo",
        "etiqueta": "Tipo de alimento",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Alimento",
        "opciones": [
          {
            "valor": "reproductora",
            "etiqueta": "Reproductora"
          },
          {
            "valor": "prepostura",
            "etiqueta": "Prepostura"
          },
          {
            "valor": "postura",
            "etiqueta": "Postura"
          },
          {
            "valor": "macho",
            "etiqueta": "Macho"
          },
          {
            "valor": "otro",
            "etiqueta": "Otro"
          }
        ]
      },
      {
        "id": "alimento_cantidad",
        "etiqueta": "Alimento servido",
        "tipo": "decimal",
        "min": 0,
        "max": 5000,
        "obligatorio": true,
        "paso": "Alimento"
      },
      {
        "id": "alimento_unidad",
        "etiqueta": "Unidad del alimento",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Alimento",
        "opciones": [
          {
            "valor": "kg",
            "etiqueta": "Kilos"
          },
          {
            "valor": "costal_20",
            "etiqueta": "Costales de 20 kg"
          },
          {
            "valor": "costal_25",
            "etiqueta": "Costales de 25 kg"
          },
          {
            "valor": "costal_40",
            "etiqueta": "Costales de 40 kg"
          },
          {
            "valor": "costal_50",
            "etiqueta": "Costales de 50 kg"
          }
        ]
      },
      {
        "id": "alimento_kg",
        "etiqueta": "Alimento en kilos",
        "tipo": "calculado",
        "unidad": "kg",
        "formula": "convertir_a_kg(alimento_cantidad, alimento_unidad)",
        "paso": "Alimento"
      },
      {
        "id": "alimento_como",
        "etiqueta": "¿Cómo sacaste la cantidad?",
        "tipo": "opcion",
        "obligatorio": true,
        "recordar": true,
        "paso": "Alimento",
        "opciones": [
          {
            "valor": "pesado",
            "etiqueta": "Lo pesé o conté costales"
          },
          {
            "valor": "calculado",
            "etiqueta": "Lo calculé por número de aves"
          }
        ]
      },
      {
        "id": "agua_litros",
        "etiqueta": "Agua",
        "tipo": "decimal",
        "unidad": "L",
        "min": 0,
        "max": 20000,
        "paso": "Agua",
        "ayuda": "Solo si la mediste. Si no, déjala vacía."
      },
      {
        "id": "huevo_primera_incubable",
        "etiqueta": "Primera incubable",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_primera_no_incubable",
        "etiqueta": "Primera no incubable",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_jumbo",
        "etiqueta": "Jumbo",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_canica",
        "etiqueta": "Canica",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_fragil",
        "etiqueta": "Frágil",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_deforme",
        "etiqueta": "Deforme",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_roto",
        "etiqueta": "Roto",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_picado",
        "etiqueta": "Picado",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "total_huevo",
        "etiqueta": "Total de huevo",
        "tipo": "calculado",
        "unidad": "piezas",
        "formula": "suma(huevo_primera_incubable, huevo_primera_no_incubable, huevo_jumbo, huevo_canica, huevo_fragil, huevo_deforme, huevo_roto, huevo_picado)",
        "paso": "Huevo"
      },
      {
        "id": "porcentaje_postura",
        "etiqueta": "% de postura",
        "tipo": "calculado",
        "unidad": "%",
        "formula": "porcentaje(total_huevo, hembras_presentes)",
        "paso": "Huevo",
        "ayuda": "Total de huevo entre hembras presentes, por 100."
      },
      {
        "id": "porcentaje_incubable",
        "etiqueta": "% de huevo incubable",
        "tipo": "calculado",
        "unidad": "%",
        "formula": "porcentaje(huevo_primera_incubable, total_huevo)",
        "paso": "Huevo"
      },
      {
        "id": "observaciones",
        "etiqueta": "Observaciones",
        "tipo": "texto",
        "paso": "Observaciones"
      },
      {
        "id": "foto",
        "etiqueta": "Foto",
        "tipo": "foto",
        "paso": "Observaciones"
      }
    ],
    "validaciones": [
      {
        "tipo": "no_mayor_que",
        "campo": "mortalidad_hembras",
        "otro": "hembras_presentes",
        "mensaje": "Las hembras muertas no pueden ser más que las presentes."
      },
      {
        "tipo": "no_mayor_que",
        "campo": "mortalidad_machos",
        "otro": "machos_presentes",
        "mensaje": "Los machos muertos no pueden ser más que los presentes."
      },
      {
        "tipo": "no_mayor_que",
        "campo": "hembras_presentes",
        "otro": "contexto.hembras_actuales",
        "severidad": "aviso",
        "mensaje": "Anotaste más hembras de las que tiene la parvada. ¿Hubo un movimiento sin registrar?"
      },
      {
        "tipo": "rango",
        "campo": "porcentaje_postura",
        "max": 100,
        "severidad": "aviso",
        "mensaje": "La postura pasa de 100 %. Revisa el huevo y las hembras presentes."
      },
      {
        "tipo": "repite_ayer",
        "campos": [
          "hembras_presentes",
          "machos_presentes",
          "mortalidad_hembras",
          "mortalidad_machos",
          "alimento_cantidad",
          "agua_litros",
          "huevo_primera_incubable",
          "huevo_primera_no_incubable",
          "huevo_jumbo",
          "huevo_canica",
          "huevo_fragil",
          "huevo_deforme",
          "huevo_roto",
          "huevo_picado"
        ]
      },
      {
        "tipo": "umbral",
        "indicador": "caida_postura_7_dias",
        "campo": "porcentaje_postura"
      },
      {
        "tipo": "umbral",
        "indicador": "mortalidad_diaria",
        "campo": "mortalidad_hembras"
      }
    ],
    "foto": "opcional",
    "sop": "SOP-PRO-01, SOP-PRO-07",
    "indicador": "% postura, huevo incubable, mortalidad, consumo real contra estándar",
    "fase": 1
  },
  {
    "codigo": "R-02",
    "version": 2,
    "vigente": true,
    "nombre": "Bitácora diaria de crecimiento",
    "modulo": "crecedora",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "diaria",
      "momento": "Cierre del día"
    },
    "frecuenciaTexto": "Diaria · Cierre del día",
    "por": "parvada",
    "quienCaptura": "Personal de campo",
    "rolesCaptura": [
      "campo",
      "responsable_centro"
    ],
    "campos": [
      {
        "id": "parvada",
        "etiqueta": "Corral y parvada",
        "tipo": "parvada",
        "obligatorio": true,
        "paso": "Aves",
        "ayuda": "La app la llena con la parvada de la tarea."
      },
      {
        "id": "hembras_presentes",
        "etiqueta": "Hembras presentes",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "max": 20000,
        "obligatorio": true,
        "paso": "Aves"
      },
      {
        "id": "mortalidad",
        "etiqueta": "Aves muertas",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "obligatorio": true,
        "paso": "Mortalidad"
      },
      {
        "id": "alimento_etapa",
        "etiqueta": "Alimento por etapa",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Alimento",
        "opciones": [
          {
            "valor": "iniciador",
            "etiqueta": "Iniciador"
          },
          {
            "valor": "crecimiento",
            "etiqueta": "Crecimiento"
          },
          {
            "valor": "desarrollo",
            "etiqueta": "Desarrollo"
          }
        ]
      },
      {
        "id": "alimento_cantidad",
        "etiqueta": "Cantidad de alimento",
        "tipo": "decimal",
        "min": 0,
        "max": 5000,
        "obligatorio": true,
        "paso": "Alimento"
      },
      {
        "id": "alimento_unidad",
        "etiqueta": "Unidad del alimento",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Alimento",
        "opciones": [
          {
            "valor": "kg",
            "etiqueta": "Kilos"
          },
          {
            "valor": "costal_20",
            "etiqueta": "Costales de 20 kg"
          },
          {
            "valor": "costal_25",
            "etiqueta": "Costales de 25 kg"
          },
          {
            "valor": "costal_40",
            "etiqueta": "Costales de 40 kg"
          },
          {
            "valor": "costal_50",
            "etiqueta": "Costales de 50 kg"
          }
        ]
      },
      {
        "id": "alimento_kg",
        "etiqueta": "Alimento en kilos",
        "tipo": "calculado",
        "unidad": "kg",
        "formula": "convertir_a_kg(alimento_cantidad, alimento_unidad)",
        "paso": "Alimento"
      },
      {
        "id": "alimento_como",
        "etiqueta": "¿Cómo sacaste la cantidad?",
        "tipo": "opcion",
        "obligatorio": true,
        "recordar": true,
        "paso": "Alimento",
        "opciones": [
          {
            "valor": "pesado",
            "etiqueta": "Lo pesé o conté costales"
          },
          {
            "valor": "calculado",
            "etiqueta": "Lo calculé por número de aves"
          }
        ]
      },
      {
        "id": "agua_litros",
        "etiqueta": "Agua",
        "tipo": "decimal",
        "unidad": "L",
        "min": 0,
        "max": 20000,
        "paso": "Agua",
        "ayuda": "Solo si la mediste. Si no, déjala vacía."
      },
      {
        "id": "temperatura_criadora",
        "etiqueta": "Temperatura de la criadora",
        "tipo": "decimal",
        "unidad": "°C",
        "min": 0,
        "max": 50,
        "paso": "Ambiente",
        "ayuda": "Si el corral ya no usa criadora, déjalo vacío."
      },
      {
        "id": "comportamiento",
        "etiqueta": "Comportamiento",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Ambiente",
        "opciones": [
          {
            "valor": "normal",
            "etiqueta": "Normal"
          },
          {
            "valor": "decaido",
            "etiqueta": "Decaído"
          },
          {
            "valor": "picaje",
            "etiqueta": "Picaje"
          }
        ]
      },
      {
        "id": "foto",
        "etiqueta": "Foto",
        "tipo": "foto",
        "paso": "Ambiente",
        "ayuda": "Tómala si hay mortalidad alta o algo raro en el corral."
      }
    ],
    "validaciones": [
      {
        "tipo": "no_mayor_que",
        "campo": "mortalidad",
        "otro": "hembras_presentes",
        "mensaje": "Las aves muertas no pueden ser más que las presentes."
      },
      {
        "tipo": "no_mayor_que",
        "campo": "hembras_presentes",
        "otro": "contexto.hembras_actuales",
        "severidad": "aviso",
        "mensaje": "Anotaste más aves de las que tiene la parvada. ¿Hubo un movimiento sin registrar?"
      },
      {
        "tipo": "rango",
        "campo": "temperatura_criadora",
        "min": 18,
        "max": 38,
        "severidad": "aviso"
      },
      {
        "tipo": "repite_ayer",
        "campos": [
          "hembras_presentes",
          "mortalidad",
          "alimento_cantidad",
          "agua_litros",
          "temperatura_criadora"
        ]
      },
      {
        "tipo": "umbral",
        "indicador": "mortalidad_diaria",
        "campo": "mortalidad"
      },
      {
        "tipo": "umbral",
        "indicador": "mortalidad_acumulada_12_semanas"
      }
    ],
    "foto": "opcional",
    "sop": "SOP-PRO-06",
    "indicador": "Mortalidad acumulada a 12 semanas, consumo real contra estándar",
    "fase": 1
  },
  {
    "codigo": "R-03",
    "version": 1,
    "vigente": true,
    "nombre": "Recolección y selección de huevo (ponedoras)",
    "modulo": "ponedora",
    "centros": [
      "CDMX",
      "TET"
    ],
    "frecuencia": {
      "tipo": "diaria",
      "momento": "Después de la recolección"
    },
    "frecuenciaTexto": "Diaria · Después de la recolección",
    "por": "area",
    "quienCaptura": "Personal de campo",
    "rolesCaptura": [
      "campo",
      "responsable_centro"
    ],
    "campos": [
      {
        "id": "area",
        "etiqueta": "Área",
        "tipo": "area",
        "obligatorio": true,
        "paso": "Área",
        "ayuda": "La app la llena con el área de la tarea."
      },
      {
        "id": "huevo_primera",
        "etiqueta": "Primera",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_jumbo",
        "etiqueta": "Jumbo",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_segunda",
        "etiqueta": "Segunda o canica",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_fragil",
        "etiqueta": "Frágil",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_deforme",
        "etiqueta": "Deforme",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_roto",
        "etiqueta": "Roto",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "huevo_picado",
        "etiqueta": "Picado",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Huevo"
      },
      {
        "id": "total_huevo",
        "etiqueta": "Total",
        "tipo": "calculado",
        "unidad": "piezas",
        "formula": "suma(huevo_primera, huevo_jumbo, huevo_segunda, huevo_fragil, huevo_deforme, huevo_roto, huevo_picado)",
        "paso": "Huevo"
      },
      {
        "id": "roto_picado",
        "etiqueta": "Roto y picado",
        "tipo": "calculado",
        "unidad": "piezas",
        "formula": "suma(huevo_roto, huevo_picado)",
        "paso": "Huevo"
      },
      {
        "id": "porcentaje_roto_picado",
        "etiqueta": "% roto y picado",
        "tipo": "calculado",
        "unidad": "%",
        "formula": "porcentaje(roto_picado, total_huevo)",
        "paso": "Huevo"
      }
    ],
    "validaciones": [
      {
        "tipo": "umbral",
        "indicador": "roto_picado",
        "campo": "porcentaje_roto_picado"
      }
    ],
    "foto": "no",
    "sop": "SOP-PRO-07",
    "indicador": "Huevo por clase, merma",
    "fase": 1
  },
  {
    "codigo": "R-04",
    "version": 2,
    "vigente": true,
    "nombre": "Lote de incubación",
    "modulo": "incubacion",
    "centros": [
      "VER",
      "VCZ"
    ],
    "frecuencia": {
      "tipo": "por_evento",
      "momento": "Carga, paso a nacedora y eclosión",
      "nota": "Plan de Veranda: jueves carga, martes nacedora. Un lote se captura en tres momentos."
    },
    "frecuenciaTexto": "Por evento (carga, nacedora, eclosión) · Jueves carga; martes nacedora (plan de Veranda)",
    "por": "centro",
    "quienCaptura": "Responsable de incubación",
    "rolesCaptura": [
      "responsable_centro",
      "campo"
    ],
    "campos": [
      {
        "id": "incubadora",
        "etiqueta": "Incubadora",
        "tipo": "area",
        "obligatorio": true,
        "paso": "Carga"
      },
      {
        "id": "fecha_ingreso",
        "etiqueta": "Fecha de ingreso",
        "tipo": "fecha",
        "obligatorio": true,
        "paso": "Carga"
      },
      {
        "id": "hora_ingreso",
        "etiqueta": "Hora de ingreso",
        "tipo": "hora",
        "obligatorio": true,
        "paso": "Carga"
      },
      {
        "id": "huevos_ingresados",
        "etiqueta": "Huevos ingresados",
        "tipo": "entero",
        "unidad": "huevos",
        "min": 1,
        "max": 50000,
        "obligatorio": true,
        "paso": "Carga"
      },
      {
        "id": "linea",
        "etiqueta": "Línea",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Carga",
        "opciones": [
          {
            "valor": "domi",
            "etiqueta": "Domi"
          },
          {
            "valor": "tetra",
            "etiqueta": "Tetra"
          },
          {
            "valor": "coral",
            "etiqueta": "Coral"
          },
          {
            "valor": "otra",
            "etiqueta": "Otra"
          }
        ]
      },
      {
        "id": "nacedora",
        "etiqueta": "Nacedora",
        "tipo": "area",
        "paso": "Nacedora"
      },
      {
        "id": "fecha_nacedora",
        "etiqueta": "Fecha a nacedora",
        "tipo": "fecha",
        "paso": "Nacedora"
      },
      {
        "id": "descartados",
        "etiqueta": "Huevos descartados al pasar",
        "tipo": "entero",
        "unidad": "huevos",
        "min": 0,
        "paso": "Nacedora"
      },
      {
        "id": "huevos_a_nacedora",
        "etiqueta": "Huevos que pasaron a nacedora",
        "tipo": "entero",
        "unidad": "huevos",
        "min": 0,
        "max": 50000,
        "paso": "Nacedora"
      },
      {
        "id": "fecha_eclosion",
        "etiqueta": "Fecha de eclosión",
        "tipo": "fecha",
        "paso": "Eclosión"
      },
      {
        "id": "nacidos_vivos",
        "etiqueta": "Nacidos vivos",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "paso": "Eclosión"
      },
      {
        "id": "nacidos_muertos",
        "etiqueta": "Nacidos muertos",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "paso": "Eclosión"
      },
      {
        "id": "no_nacidos",
        "etiqueta": "No nacidos",
        "tipo": "entero",
        "unidad": "huevos",
        "min": 0,
        "paso": "Eclosión"
      },
      {
        "id": "hembras",
        "etiqueta": "Hembras",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "paso": "Eclosión"
      },
      {
        "id": "machos",
        "etiqueta": "Machos",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "paso": "Eclosión"
      },
      {
        "id": "resultado_total",
        "etiqueta": "Vivos, muertos y no nacidos",
        "tipo": "calculado",
        "unidad": "huevos",
        "formula": "suma(nacidos_vivos, nacidos_muertos, no_nacidos)",
        "paso": "Eclosión"
      },
      {
        "id": "sexados",
        "etiqueta": "Hembras y machos",
        "tipo": "calculado",
        "unidad": "aves",
        "formula": "suma(hembras, machos)",
        "paso": "Eclosión"
      },
      {
        "id": "porcentaje_nacimiento",
        "etiqueta": "% de nacimiento",
        "tipo": "calculado",
        "unidad": "%",
        "formula": "porcentaje(nacidos_vivos, huevos_a_nacedora)",
        "paso": "Eclosión",
        "ayuda": "Nacidos vivos entre huevos que pasaron a nacedora, por 100."
      },
      {
        "id": "porcentaje_sobre_ingresados",
        "etiqueta": "% sobre huevos ingresados",
        "tipo": "calculado",
        "unidad": "%",
        "formula": "porcentaje(nacidos_vivos, huevos_ingresados)",
        "paso": "Eclosión",
        "ayuda": "Nacidos vivos entre huevos ingresados, por 100."
      },
      {
        "id": "foto",
        "etiqueta": "Foto",
        "tipo": "foto",
        "paso": "Eclosión"
      }
    ],
    "validaciones": [
      {
        "tipo": "no_mayor_que",
        "campo": "descartados",
        "otro": "huevos_ingresados",
        "mensaje": "Los huevos descartados no pueden ser más que los ingresados."
      },
      {
        "tipo": "no_mayor_que",
        "campo": "huevos_a_nacedora",
        "otro": "huevos_ingresados",
        "severidad": "aviso",
        "mensaje": "Pasaron a nacedora más huevos que los ingresados. Si contaste bien, sigue."
      },
      {
        "tipo": "no_mayor_que",
        "campo": "resultado_total",
        "otro": "huevos_a_nacedora",
        "severidad": "aviso",
        "mensaje": "Nacidos vivos, muertos y no nacidos suman más que los huevos que pasaron a nacedora. Si contaste bien, sigue."
      },
      {
        "tipo": "no_mayor_que",
        "campo": "sexados",
        "otro": "nacidos_vivos",
        "mensaje": "Hembras y machos no pueden ser más que los nacidos vivos."
      },
      {
        "tipo": "umbral",
        "indicador": "nacimiento_por_lote",
        "campo": "porcentaje_nacimiento"
      }
    ],
    "foto": "opcional",
    "sop": "SOP-PRO-05",
    "indicador": "Nacimientos por lote",
    "fase": 1
  },
  {
    "codigo": "R-05",
    "version": 2,
    "vigente": true,
    "nombre": "Vacunación",
    "modulo": "crecedora,reproductora",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "calendario",
      "momento": "Miércoles (plan de Veranda) o fecha programada",
      "nota": "Las tareas salen del calendario de vacunación de cada parvada (bloque 3, RF-CEN-09)."
    },
    "frecuenciaTexto": "Según calendario de la parvada · Miércoles (plan de Veranda) o fecha programada",
    "por": "parvada",
    "quienCaptura": "Responsable o MVZ",
    "rolesCaptura": [
      "responsable_centro",
      "mvz"
    ],
    "campos": [
      {
        "id": "parvada",
        "etiqueta": "Parvada",
        "tipo": "parvada",
        "obligatorio": true,
        "paso": "Vacuna"
      },
      {
        "id": "vacuna",
        "etiqueta": "Vacuna",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Vacuna",
        "opciones": [
          {
            "valor": "marek",
            "etiqueta": "Marek"
          },
          {
            "valor": "gumboro",
            "etiqueta": "Gumboro"
          },
          {
            "valor": "bronquitis",
            "etiqueta": "Bronquitis"
          },
          {
            "valor": "viruela",
            "etiqueta": "Viruela"
          },
          {
            "valor": "triple",
            "etiqueta": "Triple"
          },
          {
            "valor": "nc_bronquitis",
            "etiqueta": "NC + Bronquitis"
          },
          {
            "valor": "encefalomielitis",
            "etiqueta": "Encefalomielitis"
          },
          {
            "valor": "otra",
            "etiqueta": "Otra"
          }
        ]
      },
      {
        "id": "via",
        "etiqueta": "Vía",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Vacuna",
        "opciones": [
          {
            "valor": "ocular",
            "etiqueta": "Ocular"
          },
          {
            "valor": "nasal",
            "etiqueta": "Nasal"
          },
          {
            "valor": "agua",
            "etiqueta": "Agua de bebida"
          },
          {
            "valor": "aspersion",
            "etiqueta": "Aspersión"
          },
          {
            "valor": "puncion_ala",
            "etiqueta": "Punción en el ala"
          },
          {
            "valor": "subcutanea",
            "etiqueta": "Subcutánea"
          },
          {
            "valor": "intramuscular",
            "etiqueta": "Intramuscular"
          }
        ]
      },
      {
        "id": "frascos",
        "etiqueta": "Frascos",
        "tipo": "entero",
        "unidad": "frascos",
        "min": 1,
        "max": 100,
        "obligatorio": true,
        "paso": "Biológico"
      },
      {
        "id": "lote_biologico",
        "etiqueta": "Lote del biológico",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Biológico"
      },
      {
        "id": "aves_vacunadas",
        "etiqueta": "Aves vacunadas",
        "tipo": "entero",
        "unidad": "aves",
        "min": 1,
        "obligatorio": true,
        "paso": "Biológico"
      },
      {
        "id": "foto_frasco",
        "etiqueta": "Foto del frasco con el lote",
        "tipo": "foto",
        "obligatorio": true,
        "paso": "Biológico"
      }
    ],
    "validaciones": [
      {
        "tipo": "no_mayor_que",
        "campo": "aves_vacunadas",
        "otro": "contexto.aves_presentes",
        "severidad": "aviso",
        "mensaje": "La app calcula menos aves. Si contaste bien, sigue; después registra un conteo."
      }
    ],
    "foto": "obligatoria",
    "sop": "SOP-PRO-04",
    "indicador": "Vacunación al día",
    "fase": 1
  },
  {
    "codigo": "R-07",
    "version": 2,
    "vigente": true,
    "nombre": "Movimiento de parvada",
    "modulo": "crecedora,reproductora",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "por_evento",
      "momento": "Al mover aves"
    },
    "frecuenciaTexto": "Por evento · Al mover aves",
    "por": "parvada",
    "quienCaptura": "Responsable",
    "rolesCaptura": [
      "responsable_centro",
      "mvz"
    ],
    "campos": [
      {
        "id": "parvada",
        "etiqueta": "Parvada",
        "tipo": "parvada",
        "obligatorio": true,
        "paso": "Movimiento"
      },
      {
        "id": "tipo",
        "etiqueta": "Tipo de movimiento",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Movimiento",
        "opciones": [
          {
            "valor": "traslado",
            "etiqueta": "Mover toda la parvada"
          },
          {
            "valor": "separar",
            "etiqueta": "Separar aves en otra parvada"
          },
          {
            "valor": "juntar",
            "etiqueta": "Juntar con otra parvada"
          },
          {
            "valor": "entrada",
            "etiqueta": "Entrada o reposición"
          },
          {
            "valor": "salida_cliente",
            "etiqueta": "Salida a cliente u otra granja"
          },
          {
            "valor": "salida_centro",
            "etiqueta": "Salida a otro centro"
          },
          {
            "valor": "descarte",
            "etiqueta": "Descarte"
          },
          {
            "valor": "sexado",
            "etiqueta": "Sexado"
          },
          {
            "valor": "conteo",
            "etiqueta": "Conteo de aves"
          },
          {
            "valor": "cierre",
            "etiqueta": "Cerrar la parvada"
          }
        ]
      },
      {
        "id": "fecha_movimiento",
        "etiqueta": "Fecha del movimiento",
        "tipo": "fecha",
        "paso": "Movimiento",
        "ayuda": "Déjalo vacío si fue hoy"
      },
      {
        "id": "parvada_destino",
        "etiqueta": "Parvada que las recibe",
        "tipo": "parvada",
        "obligatorio": true,
        "paso": "Movimiento",
        "visibleSi": {
          "campo": "tipo",
          "igual": "juntar"
        }
      },
      {
        "id": "de_corral",
        "etiqueta": "De corral",
        "tipo": "area",
        "obligatorio": true,
        "paso": "Movimiento",
        "visibleSi": {
          "campo": "tipo",
          "igual": [
            "traslado",
            "separar",
            "juntar",
            "salida_cliente",
            "salida_centro",
            "descarte"
          ]
        }
      },
      {
        "id": "a_corral",
        "etiqueta": "A corral",
        "tipo": "area",
        "obligatorio": true,
        "paso": "Movimiento",
        "visibleSi": {
          "campo": "tipo",
          "igual": [
            "traslado",
            "separar"
          ]
        }
      },
      {
        "id": "codigo_nuevo",
        "etiqueta": "Código de la parvada nueva",
        "tipo": "texto",
        "paso": "Movimiento",
        "ayuda": "Si lo dejas vacío, será el de la parvada de origen más «-B».",
        "visibleSi": {
          "campo": "tipo",
          "igual": "separar"
        }
      },
      {
        "id": "procedencia",
        "etiqueta": "De dónde vienen",
        "tipo": "texto",
        "paso": "Movimiento",
        "visibleSi": {
          "campo": "tipo",
          "igual": "entrada"
        }
      },
      {
        "id": "hembras",
        "etiqueta": "Hembras",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "obligatorio": true,
        "paso": "Número de aves",
        "ayuda": "Pon 0 si no hay",
        "visibleSi": {
          "campo": "tipo",
          "igual": [
            "separar",
            "juntar",
            "entrada",
            "salida_cliente",
            "salida_centro",
            "descarte",
            "sexado",
            "conteo"
          ]
        }
      },
      {
        "id": "machos",
        "etiqueta": "Machos",
        "tipo": "entero",
        "unidad": "aves",
        "min": 0,
        "obligatorio": true,
        "paso": "Número de aves",
        "ayuda": "Pon 0 si no hay",
        "visibleSi": {
          "campo": "tipo",
          "igual": [
            "separar",
            "juntar",
            "entrada",
            "salida_cliente",
            "salida_centro",
            "descarte",
            "sexado",
            "conteo"
          ]
        }
      },
      {
        "id": "aves",
        "etiqueta": "Total de aves",
        "tipo": "calculado",
        "unidad": "aves",
        "formula": "suma(hembras, machos)",
        "paso": "Número de aves",
        "visibleSi": {
          "campo": "tipo",
          "igual": [
            "separar",
            "juntar",
            "entrada",
            "salida_cliente",
            "salida_centro",
            "descarte",
            "sexado",
            "conteo"
          ]
        }
      },
      {
        "id": "cliente_granja",
        "etiqueta": "Cliente o granja",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Salida de aves",
        "visibleSi": {
          "campo": "tipo",
          "igual": "salida_cliente"
        }
      },
      {
        "id": "foto_salida",
        "etiqueta": "Foto de la salida",
        "tipo": "foto",
        "obligatorio": true,
        "paso": "Salida de aves",
        "visibleSi": {
          "campo": "tipo",
          "igual": "salida_cliente"
        }
      },
      {
        "id": "centro_destino",
        "etiqueta": "Centro al que van",
        "tipo": "centro",
        "obligatorio": true,
        "paso": "Salida de aves",
        "visibleSi": {
          "campo": "tipo",
          "igual": "salida_centro"
        }
      },
      {
        "id": "motivo",
        "etiqueta": "Motivo",
        "tipo": "texto",
        "paso": "Motivo",
        "obligatorioSi": {
          "campo": "tipo",
          "igual": "cierre"
        },
        "visibleSi": {
          "campo": "tipo",
          "igual": [
            "conteo",
            "cierre"
          ]
        }
      }
    ],
    "validaciones": [
      {
        "tipo": "no_mayor_que",
        "campo": "fecha_movimiento",
        "otro": "contexto.fecha",
        "severidad": "error",
        "mensaje": "El movimiento no puede tener una fecha posterior a la de esta captura. Si fue el mismo día, deja la fecha vacía."
      },
      {
        "tipo": "rango",
        "campo": "aves",
        "min": 1,
        "severidad": "error",
        "mensaje": "Escribe cuántas aves son: por lo menos una.",
        "si": {
          "campo": "tipo",
          "igual": [
            "separar",
            "juntar",
            "entrada",
            "salida_cliente",
            "salida_centro",
            "descarte"
          ]
        }
      },
      {
        "tipo": "no_mayor_que",
        "campo": "hembras",
        "otro": "contexto.hembras_actuales",
        "severidad": "aviso",
        "mensaje": "La app calcula menos aves. Si contaste bien, sigue; después registra un conteo.",
        "si": {
          "campo": "tipo",
          "igual": [
            "separar",
            "juntar",
            "salida_cliente",
            "salida_centro",
            "descarte"
          ]
        }
      },
      {
        "tipo": "no_mayor_que",
        "campo": "machos",
        "otro": "contexto.machos_actuales",
        "severidad": "aviso",
        "mensaje": "La app calcula menos aves. Si contaste bien, sigue; después registra un conteo.",
        "si": {
          "campo": "tipo",
          "igual": [
            "separar",
            "juntar",
            "salida_cliente",
            "salida_centro",
            "descarte"
          ]
        }
      }
    ],
    "foto": "obligatoria",
    "sop": "SOP-PRO-06, SOP-COM-01",
    "indicador": "Aves disponibles contra comprometidas",
    "fase": 1
  },
  {
    "codigo": "R-08",
    "version": 2,
    "vigente": true,
    "nombre": "Inventario de alimento e insumos",
    "modulo": "planta_alimentos,bodega",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "por_evento",
      "momento": "Entradas y salidas al momento; conteo físico el día de conteo del centro",
      "nota": "El conteo físico semanal se captura con tipo de movimiento «conteo». SUPUESTO: no genera tarea en Hoy; el bloque 3 puede agregar un recordatorio del conteo."
    },
    "frecuenciaTexto": "Entradas y salidas por evento; conteo semanal · Conteo físico el día de conteo del centro",
    "por": "centro",
    "quienCaptura": "Responsable de bodega",
    "rolesCaptura": [
      "responsable_centro",
      "campo",
      "logistica"
    ],
    "campos": [
      {
        "id": "producto",
        "etiqueta": "Producto",
        "tipo": "texto",
        "catalogo": "insumos",
        "obligatorio": true,
        "paso": "Movimiento",
        "ayuda": "Por ejemplo: alimento de crecimiento, maíz, cajas."
      },
      {
        "id": "tipo_movimiento",
        "etiqueta": "Tipo de movimiento",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Movimiento",
        "opciones": [
          {
            "valor": "entrada",
            "etiqueta": "Entrada"
          },
          {
            "valor": "salida",
            "etiqueta": "Salida"
          },
          {
            "valor": "consumo",
            "etiqueta": "Consumo"
          },
          {
            "valor": "conteo",
            "etiqueta": "Conteo físico"
          }
        ]
      },
      {
        "id": "cantidad",
        "etiqueta": "Cantidad",
        "tipo": "decimal",
        "min": 0,
        "max": 100000,
        "obligatorio": true,
        "paso": "Cantidad"
      },
      {
        "id": "unidad",
        "etiqueta": "Unidad",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Cantidad",
        "opciones": [
          {
            "valor": "bulto_20",
            "etiqueta": "Bultos de 20 kg"
          },
          {
            "valor": "bulto_25",
            "etiqueta": "Bultos de 25 kg"
          },
          {
            "valor": "bulto_40",
            "etiqueta": "Bultos de 40 kg"
          },
          {
            "valor": "bulto_50",
            "etiqueta": "Bultos de 50 kg"
          },
          {
            "valor": "kg",
            "etiqueta": "Kilos"
          },
          {
            "valor": "litros",
            "etiqueta": "Litros"
          },
          {
            "valor": "frascos",
            "etiqueta": "Frascos"
          },
          {
            "valor": "piezas",
            "etiqueta": "Piezas"
          }
        ]
      },
      {
        "id": "cantidad_kg",
        "etiqueta": "Cantidad en kilos",
        "tipo": "calculado",
        "unidad": "kg",
        "formula": "convertir_a_kg(cantidad, unidad)",
        "paso": "Cantidad"
      },
      {
        "id": "origen_destino",
        "etiqueta": "Origen o destino",
        "tipo": "texto",
        "paso": "Cantidad"
      },
      {
        "id": "comprobante",
        "etiqueta": "Foto del comprobante",
        "tipo": "foto",
        "obligatorio": true,
        "paso": "Comprobante",
        "ayuda": "Si lo preparaste aquí, toma los costales.",
        "visibleSi": {
          "campo": "tipo_movimiento",
          "igual": "entrada"
        }
      }
    ],
    "validaciones": [
      {
        "tipo": "no_mayor_que",
        "campo": "cantidad_kg",
        "otro": "contexto.existencia_kg",
        "severidad": "aviso",
        "mensaje": "Con esta salida la existencia queda negativa. Revisa la cantidad o registra la entrada que falta."
      }
    ],
    "foto": "obligatoria",
    "sop": "SOP-ABA-01, SOP-PRO-08",
    "indicador": "Días de alimento, consumo real contra estándar",
    "fase": 1
  },
  {
    "codigo": "R-10",
    "version": 2,
    "vigente": true,
    "nombre": "Limpieza y desinfección",
    "modulo": "centro",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "semanal",
      "dias": [
        1,
        5
      ],
      "momento": "Lunes equipo y nidos; viernes corrales (plan de Veranda)"
    },
    "frecuenciaTexto": "Según plan semanal · Lunes equipo y nidos; viernes corrales (plan de Veranda)",
    "por": "centro",
    "quienCaptura": "Personal de campo",
    "rolesCaptura": [
      "campo",
      "responsable_centro"
    ],
    "campos": [
      {
        "id": "area",
        "etiqueta": "Área",
        "tipo": "area",
        "obligatorio": true,
        "paso": "Limpieza"
      },
      {
        "id": "tipo",
        "etiqueta": "Tipo de limpieza",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Limpieza",
        "opciones": [
          {
            "valor": "gallinaza",
            "etiqueta": "Gallinaza"
          },
          {
            "valor": "equipo",
            "etiqueta": "Equipo"
          },
          {
            "valor": "nidos",
            "etiqueta": "Nidos"
          },
          {
            "valor": "incubadora",
            "etiqueta": "Incubadora"
          },
          {
            "valor": "nacedora",
            "etiqueta": "Nacedora"
          },
          {
            "valor": "planta",
            "etiqueta": "Planta"
          },
          {
            "valor": "areas_comunes",
            "etiqueta": "Áreas comunes"
          },
          {
            "valor": "paja_nidos",
            "etiqueta": "Cambio de paja en nidos"
          },
          {
            "valor": "encalado",
            "etiqueta": "Encalado"
          },
          {
            "valor": "control_plagas",
            "etiqueta": "Control de plagas"
          },
          {
            "valor": "otro",
            "etiqueta": "Otro"
          }
        ]
      },
      {
        "id": "tipo_otro",
        "etiqueta": "¿Qué limpieza fue?",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Limpieza",
        "visibleSi": {
          "campo": "tipo",
          "igual": "otro"
        }
      },
      {
        "id": "producto",
        "etiqueta": "Producto usado",
        "tipo": "texto",
        "paso": "Limpieza"
      },
      {
        "id": "observaciones",
        "etiqueta": "Observaciones",
        "tipo": "texto",
        "paso": "Limpieza"
      },
      {
        "id": "foto_antes",
        "etiqueta": "Foto de antes",
        "tipo": "foto",
        "obligatorio": true,
        "paso": "Fotos"
      },
      {
        "id": "foto_despues",
        "etiqueta": "Foto de después",
        "tipo": "foto",
        "obligatorio": true,
        "paso": "Fotos"
      }
    ],
    "validaciones": [],
    "foto": "obligatoria",
    "sop": "SOP-PRO-10",
    "indicador": "Cumplimiento de rutinas",
    "fase": 1
  },
  {
    "codigo": "R-14",
    "version": 1,
    "vigente": true,
    "nombre": "Salida de vehículo",
    "modulo": "logistica",
    "centros": [
      "CDMX"
    ],
    "frecuencia": {
      "tipo": "por_evento",
      "momento": "Al salir y al regresar"
    },
    "frecuenciaTexto": "Por evento · Al salir y al regresar",
    "por": "centro",
    "quienCaptura": "Chofer",
    "rolesCaptura": [
      "logistica"
    ],
    "campos": [
      {
        "id": "vehiculo",
        "etiqueta": "Vehículo",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Salida",
        "ayuda": "Placas o nombre de la unidad."
      },
      {
        "id": "chofer",
        "etiqueta": "Chofer",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Salida"
      },
      {
        "id": "km_inicial",
        "etiqueta": "Kilometraje inicial",
        "tipo": "entero",
        "unidad": "km",
        "min": 0,
        "max": 2000000,
        "obligatorio": true,
        "paso": "Salida"
      },
      {
        "id": "combustible",
        "etiqueta": "Combustible",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Salida",
        "opciones": [
          {
            "valor": "0",
            "etiqueta": "Vacío"
          },
          {
            "valor": "1",
            "etiqueta": "1/4"
          },
          {
            "valor": "2",
            "etiqueta": "1/2"
          },
          {
            "valor": "3",
            "etiqueta": "3/4"
          },
          {
            "valor": "4",
            "etiqueta": "Lleno"
          }
        ],
        "ayuda": "En cuartos de tanque."
      },
      {
        "id": "destino",
        "etiqueta": "Destino",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Salida"
      },
      {
        "id": "carga",
        "etiqueta": "Carga",
        "tipo": "texto",
        "paso": "Salida"
      },
      {
        "id": "foto_odometro",
        "etiqueta": "Foto del odómetro",
        "tipo": "foto",
        "obligatorio": true,
        "paso": "Salida"
      },
      {
        "id": "km_final",
        "etiqueta": "Kilometraje final",
        "tipo": "entero",
        "unidad": "km",
        "min": 0,
        "max": 2000000,
        "paso": "Regreso",
        "ayuda": "Escríbelo al regresar."
      },
      {
        "id": "km_recorridos",
        "etiqueta": "Kilómetros recorridos",
        "tipo": "calculado",
        "unidad": "km",
        "formula": "resta(km_final, km_inicial)",
        "paso": "Regreso"
      }
    ],
    "validaciones": [
      {
        "tipo": "no_mayor_que",
        "campo": "km_inicial",
        "otro": "km_final",
        "mensaje": "El kilometraje final no puede ser menor que el inicial."
      },
      {
        "tipo": "no_mayor_que",
        "campo": "contexto.km_anterior",
        "otro": "km_inicial",
        "mensaje": "El kilometraje no puede ser menor que el último registrado de este vehículo."
      },
      {
        "tipo": "rango",
        "campo": "km_recorridos",
        "max": 1500,
        "severidad": "aviso"
      }
    ],
    "foto": "obligatoria",
    "sop": "SOP-LOG-02",
    "indicador": "Costo logístico por caja",
    "fase": 1
  },
  {
    "codigo": "R-15",
    "version": 1,
    "vigente": true,
    "nombre": "Entrega a cliente o centro",
    "modulo": "logistica",
    "centros": [
      "CDMX"
    ],
    "frecuencia": {
      "tipo": "por_evento",
      "momento": "Al entregar"
    },
    "frecuenciaTexto": "Por evento · Al entregar",
    "por": "centro",
    "quienCaptura": "Chofer o logística",
    "rolesCaptura": [
      "logistica"
    ],
    "campos": [
      {
        "id": "destino_tipo",
        "etiqueta": "Tipo de destino",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Destino",
        "opciones": [
          {
            "valor": "cliente",
            "etiqueta": "Cliente"
          },
          {
            "valor": "cedis",
            "etiqueta": "CEDIS"
          },
          {
            "valor": "centro",
            "etiqueta": "Centro"
          }
        ]
      },
      {
        "id": "destino",
        "etiqueta": "Destino",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Destino",
        "ayuda": "Nombre del cliente, CEDIS o centro."
      },
      {
        "id": "solicitud",
        "etiqueta": "Solicitud o pedido",
        "tipo": "texto",
        "paso": "Destino",
        "ayuda": "Folio de la solicitud o del pedido que se entrega."
      },
      {
        "id": "productos",
        "etiqueta": "Productos y cantidades",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Entrega",
        "ayuda": "Por ejemplo: 30 cajas de huevo, 200 pollitas."
      },
      {
        "id": "recibio",
        "etiqueta": "Recibió (nombre)",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Entrega"
      },
      {
        "id": "incidencias",
        "etiqueta": "Incidencias",
        "tipo": "texto",
        "paso": "Entrega"
      },
      {
        "id": "foto_evidencia",
        "etiqueta": "Foto de la entrega",
        "tipo": "foto",
        "obligatorio": true,
        "paso": "Evidencia"
      },
      {
        "id": "foto_firma",
        "etiqueta": "Foto de la firma de quien recibió",
        "tipo": "foto",
        "obligatorio": true,
        "paso": "Evidencia"
      }
    ],
    "validaciones": [],
    "foto": "obligatoria",
    "sop": "SOP-LOG-02, SOP-COM-01",
    "indicador": "Entregas completas y a tiempo",
    "fase": 1
  },
  {
    "codigo": "R-16",
    "version": 1,
    "vigente": true,
    "nombre": "Recepción de acopio",
    "modulo": "acopio",
    "centros": [
      "CDMX"
    ],
    "frecuencia": {
      "tipo": "por_evento",
      "momento": "Al recibir huevo de productores"
    },
    "frecuenciaTexto": "Por evento · Al recibir huevo de productores",
    "por": "centro",
    "quienCaptura": "Responsable de acopio",
    "rolesCaptura": [
      "logistica"
    ],
    "campos": [
      {
        "id": "productor",
        "etiqueta": "Productor",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Recepción"
      },
      {
        "id": "fecha",
        "etiqueta": "Fecha",
        "tipo": "fecha",
        "obligatorio": true,
        "paso": "Recepción"
      },
      {
        "id": "huevo_primera",
        "etiqueta": "Primera",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Piezas"
      },
      {
        "id": "huevo_jumbo",
        "etiqueta": "Jumbo",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "paso": "Piezas"
      },
      {
        "id": "huevo_segunda",
        "etiqueta": "Segunda o canica",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "paso": "Piezas"
      },
      {
        "id": "merma_rota",
        "etiqueta": "Rota",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Merma"
      },
      {
        "id": "merma_picada",
        "etiqueta": "Picada",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Merma"
      },
      {
        "id": "merma_fragil",
        "etiqueta": "Frágil",
        "tipo": "entero",
        "unidad": "piezas",
        "min": 0,
        "obligatorio": true,
        "paso": "Merma"
      },
      {
        "id": "merma",
        "etiqueta": "Merma",
        "tipo": "calculado",
        "unidad": "piezas",
        "formula": "suma(merma_rota, merma_picada, merma_fragil)",
        "paso": "Merma"
      },
      {
        "id": "total_piezas",
        "etiqueta": "Total recibido",
        "tipo": "calculado",
        "unidad": "piezas",
        "formula": "suma(huevo_primera, huevo_jumbo, huevo_segunda, merma)",
        "paso": "Merma"
      },
      {
        "id": "porcentaje_merma",
        "etiqueta": "% de merma",
        "tipo": "calculado",
        "unidad": "%",
        "formula": "porcentaje(merma, total_piezas)",
        "paso": "Merma"
      },
      {
        "id": "porcentaje_primera",
        "etiqueta": "% de primera",
        "tipo": "calculado",
        "unidad": "%",
        "formula": "porcentaje(huevo_primera, total_piezas)",
        "paso": "Merma"
      },
      {
        "id": "foto",
        "etiqueta": "Foto",
        "tipo": "foto",
        "paso": "Merma"
      }
    ],
    "validaciones": [
      {
        "tipo": "umbral",
        "indicador": "merma_por_productor",
        "campo": "porcentaje_merma"
      }
    ],
    "foto": "opcional",
    "sop": "SOP-LOG-01",
    "indicador": "Huevo recibido por productor, % de primera, merma",
    "fase": 1
  },
  {
    "codigo": "R-17",
    "version": 1,
    "vigente": true,
    "nombre": "Caja chica",
    "modulo": "administracion",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "por_evento",
      "momento": "Al gastar o recibir efectivo"
    },
    "frecuenciaTexto": "Por evento · Al gastar o recibir efectivo",
    "por": "centro",
    "quienCaptura": "Quien maneja la caja",
    "rolesCaptura": [
      "responsable_centro",
      "campo",
      "logistica",
      "administracion"
    ],
    "campos": [
      {
        "id": "fecha",
        "etiqueta": "Fecha",
        "tipo": "fecha",
        "obligatorio": true,
        "paso": "Movimiento",
        "destino": "finanzas.movimientos_caja"
      },
      {
        "id": "tipo",
        "etiqueta": "Ingreso o gasto",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Movimiento",
        "opciones": [
          {
            "valor": "gasto",
            "etiqueta": "Gasto"
          },
          {
            "valor": "ingreso",
            "etiqueta": "Ingreso"
          }
        ],
        "destino": "finanzas.movimientos_caja"
      },
      {
        "id": "concepto",
        "etiqueta": "Concepto",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Movimiento",
        "destino": "finanzas.movimientos_caja"
      },
      {
        "id": "categoria",
        "etiqueta": "Categoría",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Movimiento",
        "opciones": [
          {
            "valor": "alimento_insumos",
            "etiqueta": "Alimento e insumos"
          },
          {
            "valor": "combustible",
            "etiqueta": "Combustible"
          },
          {
            "valor": "mantenimiento",
            "etiqueta": "Mantenimiento"
          },
          {
            "valor": "servicios",
            "etiqueta": "Servicios"
          },
          {
            "valor": "limpieza",
            "etiqueta": "Limpieza"
          },
          {
            "valor": "papeleria",
            "etiqueta": "Papelería"
          },
          {
            "valor": "reposicion",
            "etiqueta": "Reposición de caja"
          },
          {
            "valor": "otro",
            "etiqueta": "Otro"
          }
        ],
        "destino": "finanzas.movimientos_caja"
      },
      {
        "id": "monto",
        "etiqueta": "Monto",
        "tipo": "decimal",
        "unidad": "MXN",
        "min": 0.01,
        "obligatorio": true,
        "paso": "Monto",
        "destino": "finanzas.movimientos_caja",
        "ayuda": "Solo lo ven Administración, Dirección y tú."
      },
      {
        "id": "comprobante",
        "etiqueta": "Foto del comprobante",
        "tipo": "foto",
        "obligatorio": true,
        "paso": "Comprobante",
        "destino": "finanzas.movimientos_caja"
      }
    ],
    "validaciones": [],
    "foto": "obligatoria",
    "sop": "SOP-FIN-01",
    "indicador": "Gasto por categoría y centro (restringido)",
    "fase": 1,
    "destino": "finanzas.movimientos_caja"
  },
  {
    "codigo": "R-19",
    "version": 2,
    "vigente": true,
    "nombre": "Cierre del centro",
    "modulo": "centro",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "diaria",
      "momento": "16:15",
      "nota": "Cierre de Veranda. La apertura es otra rutina (R-26)."
    },
    "frecuenciaTexto": "Diaria · Cierre (16:15) en Veranda",
    "por": "centro",
    "quienCaptura": "Responsable",
    "rolesCaptura": [
      "responsable_centro"
    ],
    "campos": [
      {
        "id": "hora",
        "etiqueta": "Hora",
        "tipo": "hora",
        "obligatorio": true,
        "paso": "Revisión"
      },
      {
        "id": "revision",
        "etiqueta": "Lista de revisión",
        "tipo": "opciones",
        "paso": "Revisión",
        "ayuda": "Marca lo que revisaste y está bien.",
        "opciones": [
          {
            "valor": "agua",
            "etiqueta": "Agua"
          },
          {
            "valor": "luz",
            "etiqueta": "Luz"
          },
          {
            "valor": "calentadores",
            "etiqueta": "Calentadores"
          },
          {
            "valor": "puertas",
            "etiqueta": "Puertas"
          },
          {
            "valor": "bitacoras_completas",
            "etiqueta": "Bitácoras completas"
          }
        ]
      },
      {
        "id": "observaciones",
        "etiqueta": "Observaciones",
        "tipo": "texto",
        "paso": "Revisión"
      },
      {
        "id": "foto",
        "etiqueta": "Foto",
        "tipo": "foto",
        "paso": "Revisión"
      }
    ],
    "validaciones": [],
    "foto": "opcional",
    "sop": "SOP-PRO-02",
    "indicador": "Cumplimiento de rutinas",
    "fase": 1
  },
  {
    "codigo": "R-20",
    "version": 1,
    "vigente": true,
    "nombre": "Plan semanal de actividades",
    "modulo": "centro",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "semanal",
      "dias": [],
      "nota": "Se configura una vez (tabla plan_semanal) y se edita cuando cambia. No genera tarea en Hoy: la actividad de cada día aparece en Hoy como «actividad del día»."
    },
    "frecuenciaTexto": "Semanal (se configura una vez)",
    "por": "centro",
    "quienCaptura": "Responsable",
    "rolesCaptura": [
      "responsable_centro"
    ],
    "campos": [
      {
        "id": "lunes",
        "etiqueta": "Lunes",
        "tipo": "texto",
        "paso": "Plan",
        "ayuda": "Ejemplo: limpieza de equipo y nidos."
      },
      {
        "id": "martes",
        "etiqueta": "Martes",
        "tipo": "texto",
        "paso": "Plan",
        "ayuda": "Ejemplo: nacedora."
      },
      {
        "id": "miercoles",
        "etiqueta": "Miércoles",
        "tipo": "texto",
        "paso": "Plan",
        "ayuda": "Ejemplo: vacunas."
      },
      {
        "id": "jueves",
        "etiqueta": "Jueves",
        "tipo": "texto",
        "paso": "Plan",
        "ayuda": "Ejemplo: incubadora."
      },
      {
        "id": "viernes",
        "etiqueta": "Viernes",
        "tipo": "texto",
        "paso": "Plan",
        "ayuda": "Ejemplo: limpieza de corrales."
      },
      {
        "id": "sabado",
        "etiqueta": "Sábado",
        "tipo": "texto",
        "paso": "Plan",
        "ayuda": "Ejemplo: informes."
      },
      {
        "id": "domingo",
        "etiqueta": "Domingo",
        "tipo": "texto",
        "paso": "Plan",
        "ayuda": "Ejemplo: recolección."
      }
    ],
    "validaciones": [],
    "foto": "no",
    "sop": "SOP-PRO-02",
    "indicador": "Cumplimiento de rutinas",
    "fase": 1
  },
  {
    "codigo": "R-21",
    "version": 2,
    "vigente": true,
    "nombre": "Informe semanal",
    "modulo": "centro",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "semanal",
      "dias": [
        6
      ],
      "momento": "Sábado"
    },
    "frecuenciaTexto": "Semanal · Sábado",
    "por": "centro",
    "quienCaptura": "Lo genera la app; firma el responsable",
    "rolesCaptura": [
      "responsable_centro"
    ],
    "campos": [
      {
        "id": "comentario",
        "etiqueta": "Comentario de la semana",
        "tipo": "texto",
        "paso": "Comentario y firma",
        "ayuda": "Las cifras ya las arma la app. No escribas precios ni pagos."
      },
      {
        "id": "faltaron_rutinas",
        "etiqueta": "¿Faltaron rutinas en la semana?",
        "tipo": "opcion",
        "obligatorio": true,
        "llenaLaApp": true,
        "paso": "Comentario y firma",
        "opciones": [
          {
            "valor": "si",
            "etiqueta": "Sí"
          },
          {
            "valor": "no",
            "etiqueta": "No"
          }
        ]
      },
      {
        "id": "rutinas_faltantes",
        "etiqueta": "¿Cuántas rutinas faltaron?",
        "tipo": "entero",
        "min": 1,
        "llenaLaApp": true,
        "paso": "Comentario y firma",
        "visibleSi": {
          "campo": "faltaron_rutinas",
          "igual": "si"
        }
      },
      {
        "id": "motivo_faltantes",
        "etiqueta": "Motivo de las rutinas faltantes",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Comentario y firma",
        "ayuda": "Escribe por qué faltaron.",
        "visibleSi": {
          "campo": "faltaron_rutinas",
          "igual": "si"
        }
      },
      {
        "id": "datos_hasta",
        "etiqueta": "Datos hasta",
        "tipo": "texto",
        "llenaLaApp": true,
        "paso": "Comentario y firma",
        "ayuda": "Lo llena la app; déjalo vacío."
      },
      {
        "id": "firma",
        "etiqueta": "Reviso y firmo el informe",
        "tipo": "booleano",
        "obligatorio": true,
        "debeSerSi": true,
        "paso": "Comentario y firma"
      }
    ],
    "validaciones": [],
    "foto": "no",
    "sop": "SOP-PRO-02",
    "indicador": "Reporte a tiempo",
    "fase": 1
  },
  {
    "codigo": "R-24",
    "version": 1,
    "vigente": true,
    "nombre": "Pedido interno de insumos a CDMX",
    "modulo": "abasto",
    "centros": [
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "por_evento",
      "momento": "Cuando falta algo"
    },
    "frecuenciaTexto": "Por evento · Cuando falta algo",
    "por": "centro",
    "quienCaptura": "Responsable de centro",
    "rolesCaptura": [
      "responsable_centro"
    ],
    "campos": [
      {
        "id": "insumo_tipo",
        "etiqueta": "Insumo",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Pedido",
        "opciones": [
          {
            "valor": "vacunas",
            "etiqueta": "Vacunas"
          },
          {
            "valor": "alimento",
            "etiqueta": "Alimento"
          },
          {
            "valor": "etiquetas",
            "etiqueta": "Etiquetas"
          },
          {
            "valor": "cajas",
            "etiqueta": "Cajas"
          },
          {
            "valor": "nitrogeno",
            "etiqueta": "Nitrógeno"
          },
          {
            "valor": "otro",
            "etiqueta": "Otro"
          }
        ]
      },
      {
        "id": "descripcion",
        "etiqueta": "Qué necesitas",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Pedido",
        "ayuda": "Por ejemplo: vacuna de Marek, 10 frascos de 1 000 dosis."
      },
      {
        "id": "cantidad",
        "etiqueta": "Cantidad",
        "tipo": "decimal",
        "min": 0.01,
        "max": 100000,
        "obligatorio": true,
        "paso": "Pedido"
      },
      {
        "id": "unidad",
        "etiqueta": "Unidad",
        "tipo": "texto",
        "obligatorio": true,
        "paso": "Pedido",
        "ayuda": "Frascos, bultos, piezas, litros..."
      },
      {
        "id": "fecha_requerida",
        "etiqueta": "Fecha requerida",
        "tipo": "fecha",
        "obligatorio": true,
        "paso": "Pedido"
      }
    ],
    "validaciones": [],
    "foto": "no",
    "sop": "SOP-ABA-01",
    "indicador": "Plan de abasto",
    "fase": 1
  },
  {
    "codigo": "R-26",
    "version": 1,
    "vigente": true,
    "nombre": "Apertura del centro",
    "modulo": "centro",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "diaria",
      "momento": "06:45",
      "nota": "Apertura de Veranda. El cierre es otra rutina (R-19)."
    },
    "frecuenciaTexto": "Diaria · Apertura (6:45) en Veranda",
    "por": "centro",
    "quienCaptura": "Responsable",
    "rolesCaptura": [
      "responsable_centro"
    ],
    "campos": [
      {
        "id": "hora",
        "etiqueta": "Hora",
        "tipo": "hora",
        "obligatorio": true,
        "paso": "Revisión"
      },
      {
        "id": "revision",
        "etiqueta": "Lista de revisión",
        "tipo": "opciones",
        "paso": "Revisión",
        "ayuda": "Marca lo que revisaste y está bien.",
        "opciones": [
          {
            "valor": "agua",
            "etiqueta": "Agua"
          },
          {
            "valor": "luz",
            "etiqueta": "Luz"
          },
          {
            "valor": "calentadores",
            "etiqueta": "Calentadores"
          },
          {
            "valor": "puertas",
            "etiqueta": "Puertas"
          }
        ]
      },
      {
        "id": "observaciones",
        "etiqueta": "Observaciones",
        "tipo": "texto",
        "paso": "Revisión"
      },
      {
        "id": "foto",
        "etiqueta": "Foto",
        "tipo": "foto",
        "paso": "Revisión"
      }
    ],
    "validaciones": [],
    "foto": "opcional",
    "sop": "SOP-PRO-02",
    "indicador": "Cumplimiento de rutinas",
    "fase": 1
  },
  {
    "codigo": "R-27",
    "version": 1,
    "vigente": true,
    "nombre": "Aplazar o aclarar una vacuna",
    "modulo": "crecedora,reproductora",
    "centros": [
      "CDMX",
      "VER",
      "VCZ",
      "TET",
      "COL"
    ],
    "frecuencia": {
      "tipo": "calendario",
      "momento": "Cuando una vacuna no se puso en su fecha",
      "nota": "No genera tarea ni sale en Capturar: se abre desde el calendario de vacunas."
    },
    "frecuenciaTexto": "Según calendario de la parvada · Cuando una vacuna no se puso en su fecha",
    "por": "parvada",
    "quienCaptura": "Responsable o MVZ",
    "rolesCaptura": [
      "responsable_centro",
      "mvz"
    ],
    "campos": [
      {
        "id": "parvada",
        "etiqueta": "Parvada",
        "tipo": "parvada",
        "obligatorio": true,
        "paso": "Dosis"
      },
      {
        "id": "vacuna",
        "etiqueta": "Vacuna",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Dosis",
        "opciones": [
          {
            "valor": "marek",
            "etiqueta": "Marek"
          },
          {
            "valor": "gumboro",
            "etiqueta": "Gumboro"
          },
          {
            "valor": "bronquitis",
            "etiqueta": "Bronquitis"
          },
          {
            "valor": "viruela",
            "etiqueta": "Viruela"
          },
          {
            "valor": "triple",
            "etiqueta": "Triple"
          },
          {
            "valor": "nc_bronquitis",
            "etiqueta": "NC + Bronquitis"
          },
          {
            "valor": "encefalomielitis",
            "etiqueta": "Encefalomielitis"
          },
          {
            "valor": "otra",
            "etiqueta": "Otra"
          }
        ]
      },
      {
        "id": "semana_plan",
        "etiqueta": "Semana del plan",
        "tipo": "entero",
        "unidad": "semanas",
        "min": 0,
        "max": 120,
        "obligatorio": true,
        "paso": "Dosis",
        "ayuda": "Semana de edad en la que tocaba, según el plan de vacunación."
      },
      {
        "id": "decision",
        "etiqueta": "¿Qué pasó?",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Decisión",
        "opciones": [
          {
            "valor": "aplazada",
            "etiqueta": "Se aplaza"
          },
          {
            "valor": "ya_aplicada",
            "etiqueta": "Ya se aplicó"
          }
        ]
      },
      {
        "id": "nueva_fecha",
        "etiqueta": "Nueva fecha",
        "tipo": "fecha",
        "obligatorio": true,
        "paso": "Decisión",
        "visibleSi": {
          "campo": "decision",
          "igual": "aplazada"
        }
      },
      {
        "id": "motivo",
        "etiqueta": "Motivo",
        "tipo": "opcion",
        "obligatorio": true,
        "paso": "Decisión",
        "visibleSi": {
          "campo": "decision",
          "igual": "aplazada"
        },
        "opciones": [
          {
            "valor": "falta_biologico",
            "etiqueta": "No llegó el biológico"
          },
          {
            "valor": "indicacion_mvz",
            "etiqueta": "Lo indicó el MVZ"
          },
          {
            "valor": "clima",
            "etiqueta": "Clima"
          },
          {
            "valor": "manejo",
            "etiqueta": "Manejo de la parvada"
          },
          {
            "valor": "otro",
            "etiqueta": "Otro"
          }
        ]
      },
      {
        "id": "fecha_aplicacion",
        "etiqueta": "Fecha en que se aplicó",
        "tipo": "fecha",
        "obligatorio": true,
        "paso": "Decisión",
        "visibleSi": {
          "campo": "decision",
          "igual": "ya_aplicada"
        }
      },
      {
        "id": "nota",
        "etiqueta": "Nota",
        "tipo": "texto",
        "paso": "Decisión"
      }
    ],
    "validaciones": [
      {
        "tipo": "no_mayor_que",
        "campo": "contexto.fecha",
        "otro": "nueva_fecha",
        "severidad": "error",
        "mensaje": "La nueva fecha ya pasó. Revisa el día, el mes y el año."
      },
      {
        "tipo": "no_mayor_que",
        "campo": "fecha_aplicacion",
        "otro": "contexto.fecha",
        "severidad": "error",
        "mensaje": "La vacuna no pudo aplicarse después del día de esta captura. Revisa el día, el mes y el año."
      }
    ],
    "foto": "no",
    "sop": "SOP-PRO-04",
    "indicador": "Vacunación al día",
    "fase": 1
  }
]
