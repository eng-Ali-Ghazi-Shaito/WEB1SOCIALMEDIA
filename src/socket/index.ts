import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";

import { ACCESS_TOKEN_COOKIE } from "@/config/cookie.config";
import { env } from "@/config/env";
import { authenticationService } from "@/services/Authentication.service";
import { socketPublisher } from "@/socket/publisher";
import { registerSocketRoutes } from "@/socket/routes";
import type {
  WebSocketServer,
} from "@/types/websockets";
//bte5od l cookie mnl header w bte2ra l acesstoken mena  eza ma la2ouha btred undefined
function readAccessToken(cookieHeader: string | string[] | undefined): string | undefined {
  const header = Array.isArray(cookieHeader) ? cookieHeader.join(";") : cookieHeader;
  if (!header) return undefined;

  const cookie = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ACCESS_TOKEN_COOKIE}=`));

  if (!cookie) return undefined;

  try {
    //takes everything after name = 
    //in url some values are wrong like %F = / so use decodeURIComponent to get the original.
    return decodeURIComponent(cookie.slice(ACCESS_TOKEN_COOKIE.length + 1));
  } catch {
    // Malformed cookie values must fail closed before they reach token verification.
    return undefined;
  }
}
//function to attach  socket to httpserver and promises to return socketserver
export function attachSocketServer(httpServer: HttpServer): WebSocketServer { 

  //io used to manage the socket.io connections and the and its the instance  holding socketserver
  //we are creating socket.io server and attacking it to httpserver 

  //think of the httpserver as the door that need to send meesage through  and recieve mesage from 
  //SocketIOServer is server class imported from socket.io used to let the socket to connect on the httpserver to send and recieve message and its object is io
  const allowedOrigin = new URL(env.APP_URL).origin;
  const io: WebSocketServer = new SocketIOServer(httpServer, {
    // WebSocket connections are not protected by browser CORS checks, so allow only this app's origin.
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      callback(null, origin === undefined || origin === allowedOrigin);
    },
  });

  //adds a check whenever client tries to connect where socket represent the client connection and next represents to continue or reject
  io.use((socket, next) => {

    const token = readAccessToken(socket.request.headers.cookie);
    if (!token) {
      next(new Error("unauthorized"));
      return;
    }

    // Use the same JWT verifier as HTTP authentication so both entry points trust the same token rules.
    //void means igonore the final result becuase of lint and typescript strict type
    void authenticationService
    //verfiy token and return promise(payload) since might take time
      .verifyToken(token)
      //recieve payload and save it inside the socket.data
      .then((payload) => {
        if (payload.exp === undefined) {
          next(new Error("unauthorized"));
          return;
        }
        socket.data.userId = payload.userId;
        socket.data.tokenExpiresAt = payload.exp;
        next();
      })
      .catch(() => next(new Error("unauthorized")));
  });
  // API services use this publisher to send notification:new after saving a notification.
  socketPublisher.attach(io);

  // Register event routes after authentication so handlers only receive verified sockets.
  registerSocketRoutes(io);

  return io;
}
