"""Create a non-personal image with known visual ground truth using stdlib only."""
import struct
import zlib
from pathlib import Path

w,h=480,360
pixels=bytearray([255]*(w*h*3))
def dot(x,y,color):
    pixels[(y*w+x)*3:(y*w+x)*3+3]=bytes(color)
for y in range(120,300):
    for x in range(30,450):
        if (x-130)**2+(y-210)**2<75**2: dot(x,y,(220,40,40))
        if 280<=x<420 and 140<=y<280: dot(x,y,(35,90,220))
glyphs=['11111/00001/00010/00100/01000/01000/01000','11110/00001/00001/01110/00001/00001/11110','00100/01100/00100/00100/00100/00100/01110','01110/10001/10001/01111/00001/00001/01110']
for number,glyph in enumerate(glyphs):
    for y,row in enumerate(glyph.split('/')):
        for x,char in enumerate(row):
            if char=='1':
                for dy in range(8):
                    for dx in range(8):dot(120+number*60+x*8+dx,25+y*8+dy,(25,25,25))
def chunk(kind,data):
    return struct.pack('!I',len(data))+kind+data+struct.pack('!I',zlib.crc32(kind+data)&0xffffffff)
scan=b''.join(b'\x00'+pixels[y*w*3:(y+1)*w*3] for y in range(h))
Path(__file__).with_name('photo-read-check.png').write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(scan))+chunk(b'IEND',b''))
