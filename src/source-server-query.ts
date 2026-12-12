import type { ServerPlayer, SourceServerQuery } from "./server-monitor";

interface SourceQueryTransport extends SourceServerQuery {
  solicit(target: { address: string; port: number; family: string }, type: "U", payload: undefined, timeout: number): Promise<Buffer>;
}

const { SourceQuerySocket } = require("source-server-query") as { SourceQuerySocket: new () => SourceQueryTransport };
const INVALID_PLAYER_RESPONSE = "Некорректный ответ A2S_PLAYER";

function parsePlayers(packet: Buffer): ServerPlayer[] {
  if (packet.length < 6 || packet.readInt32LE(0) !== -1 || packet[4] !== 0x44) {
    throw new Error(INVALID_PLAYER_RESPONSE);
  }

  const count = packet.readUInt8(5);
  const players: ServerPlayer[] = [];
  let offset = 6;
  for (let entry = 0; entry < count; entry++) {
    const nameStart = offset + 1;
    const nameEnd = packet.indexOf(0, nameStart);
    if (nameEnd === -1 || nameEnd + 9 > packet.length) {
      throw new Error(INVALID_PLAYER_RESPONSE);
    }
    const scoreOffset = nameEnd + 1;
    players.push({
      index: packet.readUInt8(offset),
      name: packet.toString("utf8", nameStart, nameEnd),
      score: packet.readInt32LE(scoreOffset),
      duration: packet.readFloatLE(scoreOffset + 4),
    });
    offset = scoreOffset + 8;
  }

  if (offset !== packet.length) throw new Error(INVALID_PLAYER_RESPONSE);
  return players;
}

export function createSourceServerQuery(): SourceServerQuery {
  const socket = new SourceQuerySocket();
  return {
    info: (host, port, timeout) => socket.info(host, port, timeout),
    async players(host, port, timeout = 1000) {
      // Reuse the library's transport and challenge handling, then validate the final packet.
      return parsePlayers(await socket.solicit({ address: host, port, family: "" }, "U", undefined, timeout));
    },
    close: () => socket.close?.(),
  };
}
