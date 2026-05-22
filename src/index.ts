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

// Eventos Socket.io
io.on('connection', (socket) => {
    console.log(`✅ Cliente conectado: ${socket.id}`)

    // Unirse a una sala
    socket.on('join-room', (roomId: string) => {
        socket.join(roomId)
        socket.to(roomId).emit('user-joined', socket.id)
        console.log(`👤 ${socket.id} se unió a sala: ${roomId}`)
    })

    // Enviar mensaje al chat
    socket.on('send-message', (data: { roomId: string, message: any }) => {
        const { roomId, message } = data
        socket.to(roomId).emit('new-message', message)
        console.log(`💬 Mensaje enviado en sala ${roomId} por ${message.senderUsername}`)
    })

    // Salir de una sala
    socket.on('leave-room', (roomId: string) => {
        socket.leave(roomId)
        socket.to(roomId).emit('user-left', socket.id)
        console.log(`👤 ${socket.id} salió de sala: ${roomId}`)
    })

    // Desconexión
    socket.on('disconnect', () => {
        console.log(`❌ Cliente desconectado: ${socket.id}`)
    })
})

server.listen(PORT, () => {
    console.log(`✅ Backend realtime corriendo en http://localhost:${PORT}`)
})