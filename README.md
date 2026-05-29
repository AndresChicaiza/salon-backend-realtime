# 🎓 Salón de Estudio — Backend Realtime (WebSocket)

Servidor **Node.js + Socket.io + TypeScript** que maneja la comunicación en tiempo real del proyecto. Permite a los usuarios conectarse a salas de estudio y recibir eventos en vivo (conexión, desconexión y eventos de sala).

## 🚀 Tecnologías

| Herramienta | Uso |
|---|---|
| Node.js + Express | Servidor HTTP base |
| Socket.io | WebSockets en tiempo real |
| TypeScript | Tipado estático |

## 📁 Estructura del Proyecto

```
src/
└── index.ts   # Entrada principal: servidor HTTP + Socket.io
```

## 🏛️ Arquitectura WebRTC P2P

El sistema utiliza una arquitectura **Peer-to-Peer (P2P)** para la transmisión de audio y video. El servidor **NO** retransmite media; solo actúa como **servidor de señalización (signaling server)** para que los clientes establezcan conexiones directas entre sí mediante WebRTC.

```
┌──────────────┐                          ┌──────────────┐
│   Cliente A  │◄── Audio/Video (P2P) ──► │   Cliente B  │
│  (Navegador) │                          │  (Navegador) │
└──────┬───────┘                          └──────┬───────┘
       │  SDP Offer/Answer, ICE Candidates       │
       │         (WebSocket signaling)           │
       └──────────────┬──────────────────────────┘
                      │
              ┌───────▼────────┐
              │  Servidor Node │
              │  (Socket.io)   │
              │  Solo señales  │
              └────────────────┘
```

### Flujo de conexión P2P

1. **Usuario A** se une a la sala → el servidor emite `user-joined` a los demás.
2. **Usuario B** (ya en la sala) recibe `user-joined` y crea un `RTCPeerConnection`.
3. **Usuario B** genera una **SDP Offer** y la envía vía `webrtc-offer` al servidor.
4. El servidor **retransmite** la offer a **Usuario A** (evento `webrtc-offer`).
5. **Usuario A** crea su `RTCPeerConnection`, establece la offer remota, genera una **SDP Answer** y la envía vía `webrtc-answer`.
6. El servidor retransmite la answer a **Usuario B**.
7. Ambos intercambian **ICE Candidates** vía `webrtc-ice-candidate` hasta encontrar una ruta de red viable.
8. Una vez establecida la conexión P2P, el audio y video fluyen **directamente** entre los navegadores sin pasar por el servidor.

### Servidores STUN utilizados

Los clientes usan los siguientes servidores STUN públicos de Google para descubrir sus IPs públicas y atravesar NATs:

- `stun:stun.l.google.com:19302`
- `stun:stun1.l.google.com:19302`
- `stun:stun2.l.google.com:19302`

---

## 📡 Eventos de Socket.io

### Eventos del Cliente → Servidor

| Evento | Payload | Descripción |
|--------|---------|-------------|
| `join-room` | `{ roomId: string, user?: { uid, username, displayName, avatarUrl } }` | El cliente solicita unirse a una sala. Envía su info de perfil para el listado de participantes. |
| `leave-room` | `roomId: string` | El cliente abandona una sala. |
| `send-message` | `{ roomId: string, message: ChatMessage }` | Envía un mensaje de chat a todos los participantes de la sala. |
| `toggle-media` | `{ type: 'mic' \| 'cam', state: boolean }` | Notifica que el usuario activó/desactivó su micrófono o cámara. El servidor actualiza el estado del participante y retransmite la lista actualizada. |
| `webrtc-offer` | `{ targetSocketId: string, offer: RTCSessionDescriptionInit }` | Envía una oferta SDP al peer objetivo para iniciar la conexión P2P. |
| `webrtc-answer` | `{ targetSocketId: string, answer: RTCSessionDescriptionInit }` | Responde a una oferta SDP del peer que inició la conexión. |
| `webrtc-ice-candidate` | `{ targetSocketId: string, candidate: RTCIceCandidateInit }` | Envía un candidato ICE al peer objetivo para la negociación de ruta de red. |

### Eventos del Servidor → Cliente

| Evento | Payload | Descripción |
|--------|---------|-------------|
| `user-joined` | `socketId: string` | Notifica a la sala que un nuevo usuario se conectó. Los peers existentes deben iniciar la llamada P2P. |
| `user-left` | `socketId: string` | Notifica a la sala que un usuario se desconectó. Los peers deben cerrar la conexión P2P correspondiente. |
| `room-participants` | `Participant[]` | Lista completa de participantes con sus estados de media (`isMicOn`, `isCamOn`). Se emite al unirse, al salir, y al cambiar estado de media. |
| `new-message` | `ChatMessage` | Retransmite un mensaje de chat a los demás participantes de la sala. |
| `webrtc-offer` | `{ fromSocketId: string, offer: RTCSessionDescriptionInit }` | Retransmite la oferta SDP al destinatario. |
| `webrtc-answer` | `{ fromSocketId: string, answer: RTCSessionDescriptionInit }` | Retransmite la respuesta SDP al destinatario. |
| `webrtc-ice-candidate` | `{ fromSocketId: string, candidate: RTCIceCandidateInit }` | Retransmite el candidato ICE al destinatario. |

### Interfaz `Participant`

```typescript
interface Participant {
    socketId: string    // ID único del socket
    uid: string         // UID de Firebase Auth
    username: string    // Nombre de usuario
    displayName: string // Nombre visible
    avatarUrl: string   // URL del avatar
    isMicOn?: boolean   // Estado del micrófono (true = activo)
    isCamOn?: boolean   // Estado de la cámara (true = activa)
}
```

### Ejemplo completo de conexión (cliente TypeScript)

```typescript
import { io } from 'socket.io-client'

const socket = io('http://localhost:5000', {
    transports: ['websocket'],
    reconnection: true,
})

// 1. Unirse a una sala con datos de perfil
socket.emit('join-room', {
    roomId: 'abc123',
    user: {
        uid: 'firebase-uid',
        username: 'juanperez',
        displayName: 'Juan Pérez',
        avatarUrl: 'https://example.com/avatar.png'
    }
})

// 2. Escuchar lista de participantes (incluye estados de media)
socket.on('room-participants', (participants) => {
    participants.forEach(p => {
        console.log(`${p.displayName}: mic=${p.isMicOn}, cam=${p.isCamOn}`)
    })
})

// 3. Señalización WebRTC: Crear oferta
socket.on('user-joined', async (newSocketId) => {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    socket.emit('webrtc-offer', { targetSocketId: newSocketId, offer })
})

// 4. Notificar cambio de estado de media
socket.emit('toggle-media', { type: 'mic', state: false }) // Silenciar micrófono

// 5. Desconectarse
socket.emit('leave-room', 'abc123')
socket.disconnect()
```

## ⚙️ Variables de Entorno

Crea un archivo `.env` en la raíz:

```env
PORT=5000
FRONTEND_URL=http://localhost:5173
```

## 🏃 Cómo correr el proyecto

```bash
# Instalar dependencias
npm install

# Servidor de desarrollo (con hot-reload)
npm run dev

# Compilar TypeScript
npm run build

# Correr producción (requiere build previo)
npm run start
```

El servidor estará disponible en `http://localhost:5000`.

### 🩺 Ruta de Salud

```
GET http://localhost:5000/health
```

Respuesta:
```json
{
  "status": "ok",
  "service": "backend-realtime",
  "timestamp": "2026-05-22T01:00:00.000Z"
}
```

## 🔒 Autenticación en Sockets

Actualmente el servidor acepta conexiones sin token para la fase inicial (TS-02). En fases posteriores se puede agregar un middleware de Socket.io para verificar el token de Firebase:

```typescript
io.use(async (socket, next) => {
  const token = socket.handshake.auth.token
  // verificar token con Firebase Admin
  next()
})
```

## 🌐 Despliegue en Render

El proyecto incluye `render.yaml` para despliegue automático como servicio **Web Service** en [Render.com](https://render.com).

> ⚠️ En Render, los WebSockets requieren plan **Starter** o superior para funcionar correctamente.

## 🔗 Servicios Relacionados

- **Backend Principal (REST API):** Ver `salon-backend-main` — gestiona usuarios y salas en Firestore.
- **Frontend:** Ver `salon-frontend` — interfaz de usuario en React.
