/** Chrome toolbar icons drawn from Goobi's pixel grid, with a transparent background. */
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
const grid = [
  "....cccccccc....","...cccccccccc...","..cccccccccccc..",".cccccccccccccc.",
  ".cccccccccccccc.",".ccccewccwecccc.",".cccceecceecccc.",".cccceecceecccc.",
  ".cccccccccccccc.",".cccccccccccccc.","..cccccccccccc..","...ccc....ccc...",
];
const color = { c: [234,136,96,255], e: [26,18,6,255], w: [255,249,240,255] };
function uint(n) { const buf = Buffer.alloc(4); buf.writeUInt32BE(n >>> 0); return buf; }
function chunk(name, body) {
  const data = Buffer.concat([Buffer.from(name),body]);
  let crc = -1;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return Buffer.concat([uint(body.length),data,uint(~crc)]);
}
for (const size of [16,32,48,128]) {
  const pixels = Buffer.alloc((size*4+1)*size);
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const pixel = grid[Math.floor(y*16/size)-2]?.[Math.floor(x*16/size)];
    if (color[pixel]) pixels.set(color[pixel],y*(size*4+1)+1+x*4);
  }
  writeFileSync(new URL(`../src/icons/goobi-${size}.png`,import.meta.url),Buffer.concat([
    Buffer.from("89504e470d0a1a0a","hex"),
    chunk("IHDR",Buffer.concat([uint(size),uint(size),Buffer.from([8,6,0,0,0])])),
    chunk("IDAT",deflateSync(pixels)),chunk("IEND",Buffer.alloc(0)),
  ]));
}
