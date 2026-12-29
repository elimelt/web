"""sizes.py FILE MB: folio sizes (KiB: MB of file) in which FILE's first MB are cached, by /proc/self/pagemap and /proc/kpageflags"""
import mmap,os,struct,sys,collections
f=os.open(sys.argv[1],os.O_RDONLY); n=int(sys.argv[2])*256
os.posix_fadvise(f,0,0,os.POSIX_FADV_DONTNEED)
for i in range(n//256): os.pread(f,1<<20,i<<20)
import ctypes
libc=ctypes.CDLL(None); libc.mmap.restype=ctypes.c_void_p
a=libc.mmap(None,ctypes.c_size_t(n*4096),1,0x8001,f,ctypes.c_long(0)) # shared, populate
pm=open('/proc/self/pagemap','rb'); kf=open('/proc/kpageflags','rb')
pm.seek(a//4096*8); e=struct.unpack(f'{n}Q',pm.read(n*8))
sizes=collections.Counter(); run=0; seq=[]
for x in e:
    kf.seek((x&((1<<55)-1))*8); fl=struct.unpack('Q',kf.read(8))[0]
    if fl>>16&1: seq[-1]+=1      # tail
    else: seq.append(1)
for s in seq: sizes[s]+=s
print({k*4:v/256 for k,v in sorted(sizes.items())}, 'first', [s*4 for s in seq[:12]])
os.posix_fadvise(f,0,0,os.POSIX_FADV_DONTNEED)
