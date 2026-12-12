import { strict as assert } from "node:assert";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { test, type TestContext } from "node:test";
import { createSourceServerQuery } from "../src/source-server-query";

const EMPTY_PLAYER_RESPONSE = Buffer.from([0xff, 0xff, 0xff, 0xff, 0x44, 0]);

async function servePackets(context: TestContext, packets: Buffer[]) {
  const server = createSocket("udp4");
  const query = createSourceServerQuery();
  server.on("message", (request, sender) => {
    assert.equal(request[4], 0x55);
    const packet = packets.shift();
    assert.ok(packet);
    server.send(packet, sender.port, sender.address);
  });
  const listening = once(server, "listening");
  server.bind(0, "127.0.0.1");
  await listening;
  context.after(() => {
    query.close?.();
    server.close();
  });
  const { port } = server.address();
  return () => query.players("127.0.0.1", port, 1000);
}

test("PLAYER reads a valid empty reply after the challenge and parses a roster with names", async (context) => {
  const challenge = Buffer.from([0xff, 0xff, 0xff, 0xff, 0x41, 1, 2, 3, 4]);
  const stats = Buffer.alloc(8);
  stats.writeInt32LE(7);
  stats.writeFloatLE(12.5, 4);
  const list = Buffer.concat([
    Buffer.from([0xff, 0xff, 0xff, 0xff, 0x44, 1, 3]),
    Buffer.from("Игрок\0"),
    stats,
  ]);
  const players = await servePackets(context, [challenge, EMPTY_PLAYER_RESPONSE, list]);
  assert.deepEqual(await players(), []);
  assert.deepEqual(await players(), [{ index: 3, name: "Игрок", score: 7, duration: 12.5 }]);
});

test("PLAYER rejects wrong headers, truncated records and extra bytes after an empty list", async (context) => {
  const players = await servePackets(context, [
    Buffer.from([0xff, 0xff, 0xff, 0xff, 0x49, 0]),
    Buffer.from([0xff, 0xff, 0xff, 0xff, 0x44, 1, 0, 0]),
    Buffer.concat([EMPTY_PLAYER_RESPONSE, Buffer.from([1])]),
  ]);
  for (let i = 0; i < 3; i++) await assert.rejects(players(), /Некорректный ответ A2S_PLAYER/);
});
