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

## 📡 Eventos de Socket.io

### Eventos del Servidor → Cliente

| Evento | Payload | Descripción |
|--------|---------|-------------|
| `user-joined` | `socketId: string` | Notifica a la sala que un usuario se conectó |
| `user-left` | `socketId: string` | Notifica a la sala que un usuario se desconectó |

### Eventos del Cliente → Servidor

| Evento | Payload | Descripción |
|--------|---------|-------------|
| `join-room` | `roomId: string` | El cliente solicita unirse a una sala |
| `leave-room` | `roomId: string` | El cliente abandona una sala |

### Ejemplo de conexión (JavaScript cliente)

```javascript
import { io } from 'socket.io-client'

const socket = io('http://localhost:5000')

// Unirse a una sala
socket.emit('join-room', 'id-de-la-sala')

// Escuchar cuando otro usuario se une
socket.on('user-joined', (socketId) => {
  console.log(`Nuevo usuario conectado: ${socketId}`)
})

// Desconectarse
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
