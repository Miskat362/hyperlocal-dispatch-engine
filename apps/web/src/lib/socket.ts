import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { SocketEvents } from '@logistics/shared';

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';
export const socket: Socket = io(API_URL, { transports: ['websocket'] });

export { SocketEvents };
