# La casa y la tele

Para quien lleva GameTable en una taberna, un club o en su casa. [In English](../house-guide.md).

## La tele como mesa

1. En la tele, abre la dirección que GameTable muestra al arrancar, con `/tv` al final
   (por ejemplo `http://192.168.1.20:3000/tv`). Aparece un código de cuatro letras.
2. El DM abre su campaña, pulsa **📺 Pantalla** y escribe el código.

Si la tele está conectada por HDMI a la computadora del DM, elige **Una pantalla conectada a esta
computadora** y arrastra la ventana nueva hacia ella.

**Qué muestra**

| Opción | Cuándo usarla |
|---|---|
| **Todo lo explorado** | La tele está en la pared. Crece a medida que descubres el mapa. |
| **Una zona** | Quieres una sala, en grande. Dibuja un recuadro en tu mapa. |
| **Para miniaturas** | La tele está acostada. Cada cuadro mide una pulgada. |

Para miniaturas, escribe el tamaño de la tele en pulgadas (de esquina a esquina) y pulsa **Comprobar con una
regla**. Si la barra no mide lo que dice, escribe lo que mediste y se corrige sola. Después, con **T** mueves
lo que muestra la tele. También puedes quitar las fichas de los héroes, girar la imagen u ocultar los
dados, el orden de turnos y el código.

**Antes de la primera noche**

- Usa una computadora con cable HDMI, o un dispositivo de streaming con un navegador actual. El navegador
  de algunas teles es muy antiguo, y la página lo avisa. No hemos probado todas las teles: prueba la tuya
  antes de que llegue la gente.
- Apaga el apagado automático de la tele y pon el tamaño de imagen en "1:1", "Just scan" o "Completo".
  Si no, recorta los bordes y una pulgada deja de ser una pulgada.
- Si la tele está acostada, protege el vidrio. Las miniaturas y las bebidas no lo tratan bien.

## La página de tu casa

**🏠 Tu casa** (arriba a la derecha, solo para la primera cuenta) tiene el nombre del lugar, quién puede
ser DM, y la página pública **/tonight** con las mesas que aceptan jugadores. Esa página también imprime
un cartel con código QR.

**Quién puede crear una cuenta de DM**

- **Con el código de la casa**: quien sepa las seis letras.
- **Lo piden y yo apruebo**: llenan el formulario, ves quién es y pulsas **Aprobar**.
- **Cualquiera**, o **Solo yo**.

Los jugadores nunca necesitan cuenta.

## Modo taberna

Está apagado hasta que lo actives en **Tu casa**. En un hogar, déjalo apagado.

Con él activado, **los jugadores y las teles no pueden entrar a la mesa de un DM hasta que la aceptes**.
Los DM pueden entrar y preparar cuando quieran.

1. Escribe tus mesas, una por línea ("Mesa de la ventana", "Barra").
2. Un DM abre **Invitar jugadores** y pide una mesa: **mi grupo** (privada) o **abierta a jugadores**, con
   el día, las horas y cuántas personas.
3. Aparece en **Tu casa**. Elige la mesa, responde si quieres y pulsa **Aceptar**. La página no te deja
   dar la misma mesa dos veces a la misma hora.
4. Quien ya tenía el enlace espera en una página que se abre sola. Las mesas abiertas salen también en
   **/tonight**, hasta con dos semanas de adelanto.
5. **Cerrar** la termina: los jugadores y la tele salen, y el DM lo conserva todo.

Además puedes:

- **Reservar una mesa para un DM** que te llamó. La ve en **Invitar jugadores** y elige la aventura.
- **☆ De confianza**: las mesas de ese DM se aceptan solas. Igual las ves.
- **Pausar** a un DM: sus jugadores salen ahora y no puede abrir mesas. Aún puede exportar su trabajo.
- **Mesas jugadas**: cuántas mesas dirigió cada DM en un mes, y un archivo para una hoja de cálculo.

Una mesa que nadie cierra termina sola ocho horas después de la hora prevista.

**Dinero.** GameTable no maneja dinero. Si cobras por una mesa, lo haces a tu manera.

**Qué puedes ver.** Ves quién dirige, cuándo, cuántas personas y el nombre de la aventura. Las páginas no
te muestran las notas secretas de un DM, pero **Guardar copia** (más abajo) lo pone todo en un archivo, con
los secretos. Los respaldos también: cuídalos, y no mires si además juegas.

**DM que preparan en casa.** Tu servidor está solo en tu Wi-Fi. Pueden usar GameTable en su propia
computadora, **exportar** la campaña e **importarla** en tu local.

## DM que dejaron de venir, y el espacio

**Tu casa → Los DM y el espacio** responde tres preguntas.

**¿Qué tan lleno está?** La barra muestra lo que ocupan las imágenes de GameTable y lo que queda libre en la
computadora. Te avisa con menos de 5 GB. Con menos de 1 GB, GameTable no acepta más imágenes, para que las
partidas puedan seguir.

**¿Quién sigue viniendo?** Cada DM muestra su última visita y el espacio que ocupa. Ordénalos por **Quien lleva
más sin venir** o **Quien ocupa más**. Abre uno para ver cada campaña: cuánto ocupa, cuándo se jugó por última
vez con jugadores y cuándo la abrió su DM. 💤 significa seis meses sin uso.

**¿Qué puedo hacer?** De lo más suave a lo definitivo:

1. **Cada DM puede usar** 2 GB, si no lo cambias. A un DM puedes darle más o menos. Al llegar al límite no
   puede agregar imágenes, pero todo lo que tiene sigue funcionando. Tú no tienes límite.
2. **Escribirle** abre un correo con los nombres de sus campañas y le pregunta si todavía las usa.
3. **Guardar copia** descarga una campaña a tu computadora. Luego **Quitar** la borra de aquí. El DM verá un
   aviso la próxima vez que entre, y puede importar la copia otra vez. No puedes quitar una que su DM tiene abierta.
4. **Eliminar cuenta** se lleva todo lo que tiene aquí, sin copia.

GameTable nunca borra una campaña por su cuenta. **Limpiar** aparece cuando quedan imágenes de mapas y cartas que
ya se habían borrado.

## Cuidarlo

En la carpeta de GameTable (en Windows, sin `./`):

```bash
./gametable backup      # cuentas, campañas, mapas e imágenes en un archivo, en backups/
./gametable restore     # recupera una copia; antes guarda lo que hay ahora
./gametable password    # una contraseña nueva para quien no puede entrar
./gametable update      # hace una copia y luego actualiza
```

De vez en cuando, guarda la copia en otro disco.
