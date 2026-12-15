// The errno openat(AT_FDCWD, "/tmp/ap/d/f", O_RDONLY or O_WRONLY) returned on
// Linux 6.18.44 for each of the 144 setups ap.c runs, from
// overview-experiments/matrix.jsonl beside the note. One letter per setup, in
// ap.c's loop order (seccomp, caller, dir, file, landlock, access, the last
// varying fastest): o = opened, p = EPERM, a = EACCES, n = ENOENT. Written by
// a short Python script that indexes matrix.jsonl by those six fields; the
// test checks the string against the rows in test/access-path.fixture.json.

export const KERNEL = "Linux 6.18.44";

export const RECORDED =
  "oaaaaaaannnnaaaaaaaaaaaaoaaaoaaannnnoaaaoaaannnnooaaooaannnnooaaooaannnn" +
  "pppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppp";
