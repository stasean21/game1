import { io } from "socket.io-client";

// Пустой URL → Socket.IO коннектится к тому же origin, откуда загружена страница.
// Vite proxy (/socket.io → localhost:3001) работает и с компьютера, и с телефона по LAN.
// Если нужен отдельный бекенд-хост (прод), задай VITE_BACKEND_URL.
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL ?? "";

export const socket = io(BACKEND_URL, {
  autoConnect: false,
});
