import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import cors from 'cors'
import dotenv from 'dotenv'
dotenv.config()

const app = express()
const server = createServer(app)
const PORT = process.env.PORT || 5000

const io = new Server(server, {
    cors: {
        origin: '*', // Permitir todos los orígenes para evitar bloqueos de CORS en Render/Vercel
        methods: ['GET', 'POST'],
    },
})

app.use(cors({
    origin: '*', // Permitir todos los orígenes para evitar bloqueos de CORS
}))

// Ruta de salud
app.get('/health', (_req, res) => {
    res.json({
        status: 'ok',
        service: 'backend-realtime',
        timestamp: new Date().toISOString(),
    })
})

/**
 * Representa a un usuario conectado a una sala de videollamada
 */
interface Participant {
    socketId: string
    uid: string
    username: string
    displayName: string
    avatarUrl: string
    isMicOn?: boolean
    isCamOn?: boolean
    isScreenSharing?: boolean
}

// Maps para rastrear usuarios y salas
const roomParticipants = new Map<string, Map<string, Participant>>() // roomId -> Map(socketId -> Participant)
const socketToRoom = new Map<string, string>() // socketId -> roomId

// Eventos Socket.io
io.on('connection', (socket) => {
    console.log(`✅ Cliente conectado: ${socket.id}`)

    // Unirse a una sala
    socket.on('join-room', (data: { roomId: string, user?: Omit<Participant, 'socketId'> }) => {
        // Compatibilidad hacia atrás (si solo mandan el roomId como string)
        const roomId = typeof data === 'string' ? data : data.roomId
        const userData = typeof data === 'object' ? data.user : null
        
        socket.join(roomId)
        socketToRoom.set(socket.id, roomId)
        
        if (userData) {
            if (!roomParticipants.has(roomId)) {
                roomParticipants.set(roomId, new Map())
            }
            const roomMap = roomParticipants.get(roomId)!
            roomMap.set(socket.id, { 
                ...userData, 
                socketId: socket.id,
                isMicOn: true,
                isCamOn: true,
                isScreenSharing: false
            })
            
            // Enviar la lista de participantes actual a la sala entera (incluyendo el nuevo)
            io.to(roomId).emit('room-participants', Array.from(roomMap.values()))
        }
        
        socket.to(roomId).emit('user-joined', socket.id)
        console.log(`👤 ${socket.id} se unió a sala: ${roomId}`)
    })

    // Enviar mensaje al chat
    socket.on('send-message', (data: { roomId: string, message: any }) => {
        const { roomId, message } = data
        socket.to(roomId).emit('new-message', message)
        console.log(`💬 Mensaje enviado en sala ${roomId} por ${message.senderUsername}`)
    })

    // ─── WebRTC Signaling y Estados ─────────────────────────────────
    
    /**
     * Alternar estado de medios (Micrófono o Cámara)
     * Cuando un usuario silencia su micrófono o apaga su cámara, retransmitimos
     * la lista de participantes actualizada a toda la sala.
     */
    socket.on('toggle-media', (data: { type: 'mic' | 'cam', state: boolean }) => {
        const roomId = socketToRoom.get(socket.id)
        if (roomId) {
            const roomMap = roomParticipants.get(roomId)
            if (roomMap) {
                const participant = roomMap.get(socket.id)
                if (participant) {
                    if (data.type === 'mic') participant.isMicOn = data.state
                    if (data.type === 'cam') participant.isCamOn = data.state
                    roomMap.set(socket.id, participant)
                    io.to(roomId).emit('room-participants', Array.from(roomMap.values()))
                }
            }
        }
    })

    /**
     * Alternar estado de screen sharing
     * Retransmite a toda la sala quién está compartiendo pantalla
     * para cambiar el layout al estilo Google Meet.
     */
    socket.on('toggle-screen-share', (data: { state: boolean }) => {
        const roomId = socketToRoom.get(socket.id)
        if (roomId) {
            const roomMap = roomParticipants.get(roomId)
            if (roomMap) {
                const participant = roomMap.get(socket.id)
                if (participant) {
                    participant.isScreenSharing = data.state
                    roomMap.set(socket.id, participant)
                    io.to(roomId).emit('room-participants', Array.from(roomMap.values()))
                    console.log(`🖥️ ${socket.id} ${data.state ? 'inició' : 'detuvo'} screen sharing en sala ${roomId}`)
                }
            }
        }
    })

    /**
     * WebRTC P2P Signaling
     * Estos eventos retransmiten los paquetes SDP y candidatos ICE al peer objetivo
     * para establecer la conexión punto a punto directa sin pasar el media por el servidor.
     */
    // Retransmitir oferta WebRTC al destinatario específico
    socket.on('webrtc-offer', (data: { targetSocketId: string, offer: any }) => {
        socket.to(data.targetSocketId).emit('webrtc-offer', {
            fromSocketId: socket.id,
            offer: data.offer,
        })
        console.log(`📡 WebRTC offer de ${socket.id} → ${data.targetSocketId}`)
    })

    // Retransmitir respuesta WebRTC al destinatario específico
    socket.on('webrtc-answer', (data: { targetSocketId: string, answer: any }) => {
        socket.to(data.targetSocketId).emit('webrtc-answer', {
            fromSocketId: socket.id,
            answer: data.answer,
        })
        console.log(`📡 WebRTC answer de ${socket.id} → ${data.targetSocketId}`)
    })

    // Retransmitir candidato ICE al destinatario específico
    socket.on('webrtc-ice-candidate', (data: { targetSocketId: string, candidate: any }) => {
        socket.to(data.targetSocketId).emit('webrtc-ice-candidate', {
            fromSocketId: socket.id,
            candidate: data.candidate,
        })
    })

    // Salir de una sala
    socket.on('leave-room', (roomId: string) => {
        socket.leave(roomId)
        handleUserLeave(socket.id, roomId)
        console.log(`👤 ${socket.id} salió de sala: ${roomId}`)
    })

    // Desconexión
    socket.on('disconnect', () => {
        const roomId = socketToRoom.get(socket.id)
        if (roomId) {
            handleUserLeave(socket.id, roomId)
        }
        console.log(`❌ Cliente desconectado: ${socket.id}`)
    })

    function handleUserLeave(socketId: string, roomId: string) {
        socketToRoom.delete(socketId)
        const roomMap = roomParticipants.get(roomId)
        if (roomMap) {
            roomMap.delete(socketId)
            io.to(roomId).emit('room-participants', Array.from(roomMap.values()))
            if (roomMap.size === 0) {
                roomParticipants.delete(roomId)
            }
        }
        socket.to(roomId).emit('user-left', socketId)
    }
})

server.listen(PORT, () => {
    console.log(`✅ Backend realtime corriendo en http://localhost:${PORT}`)
})