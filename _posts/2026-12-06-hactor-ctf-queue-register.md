---
section: ctf
description: "리눅스 커널의 공지 큐에서 취소된 작업과 비동기 처리 사이에 생기는 객체 수명 문제를 분석한다."
title: "Queue Register"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, pwn]
tags: [writeup, hactor-ctf, pwn]
ctf_event: "2026 HACTOR CTF"
challenge: "Queue Register"
challenge_category: "Pwn / Linux Kernel"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/queue-register.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

- **제목:** Queue Register
- **분야:** Pwn / Linux Kernel
- **환경:** 배정된 TCP QEMU 게스트, Linux x86-64 + KVM/QEMU 로컬 환경
- **제공 파일:** `Queue-Register_v9-candidate.zip` (`relayq.c`, `relayq.h`,
  `relayq.ko`, `rqctl.c`, `rqctl`, `local.py`, QEMU guest image, 로컬 테스트 자료)
- **플래그 형식:** `HACTOR{...}`

> 공지 큐의 생명주기를 조사하고 보호된 영수증을 확인하세요.
> 고정 QEMU 게스트, 커널 모듈과 장치 인터페이스 자료가 제공됩니다.
>
> 첨부된 로컬 환경에서 공격 흐름을 완성한 뒤, 같은 익스플로잇을 대회
> 인스턴스에 적용해 실제 플래그를 획득하세요. 로컬 이미지의 테스트 값은
> 동작 확인용이므로 대회에 제출할 수 없습니다.

## 요약

`relayq` 모듈의 worker는 notice 포인터를 가져가지만 참조 카운트를 올리지 않는다.
`RQ_CANCEL`이 320바이트 notice를 해제한 뒤에도 worker와 `audit_notice`가 같은 주소를
계속 사용한다. 이 UAF를 두 번 재할당해 다음을 얻는다.

1. 320바이트 `pipe_buffer[8]`로 재할당하여 kernel text pointer를 누출한다.
2. System V `msg_msg` 객체로 재할당하여 callback을 바꾸고 heap 주소와 ROP chain을
   동시에 준비한다.
3. `RQ_DISPATCH`의 두 메타데이터 word가 콜백 호출 시점의 kernel stack에 있는 것을
   이용해 message 본문으로 stack을 pivot한다.
4. `commit_creds(&init_cred)` 후 사용자 공간으로 돌아와 보호 파일을 읽는다.

`exploit.c`는 주어진 Ubuntu 6.8.0-147 guest에 맞춘 결정론적 exploit이다. 고정된
값은 배포 이미지에서 구한 non-KASLR symbol/gadget offset뿐이며, KASLR slide·heap 주소·플래그는
모두 런타임에 구한다.

## 실행

스태틱 바이너리를 만들 수 있는 Linux x86-64 환경에서:

```bash
make
```

빌드 환경이 없으면 같이 제공된 x86-64 ELF `exploit.prebuilt`를 그대로 쓸 수 있다.
이 파일은 `exploit.c`의 검증된 빌드이며 SHA-256은
`cd52addacb8da2e9df2cf6fc8af1222b926a7ac245a1ff7390f22b062ccd0052`다.

참가자 ZIP을 이 디렉터리 옆의 `player/`에 풀었다고 가정하면:

```bash
sudo python3 player/local.py up
python3 send.py --host 127.0.0.1 --port 43339 ./exploit
# 또는 ./exploit.prebuilt
sudo python3 player/local.py down
```

원격 인스턴스:

```bash
python3 send.py --host HOST --port PORT --token <32-hex> ./exploit
# 또는 HACTOR_TCP_TOKEN=<32-hex> 환경 변수 사용
```

`send.py`는 스태틱 ELF를 base64로 TCP shell에 올리고 실행 상태와 출력을 그대로
반환한다. 성공 시 `after dispatch uid=0 euid=0`과 현재 인스턴스의 플래그가 나온다.
이 VM은 한 부팅에서 하나의 queue cycle만 허용하므로 reclaim이 실패했다면 인스턴스를
재시작해야 한다.

## 1. 수명 오류

문제의 핵심 코드는 worker의 다음 흐름이다.

```c
notice = list_first_entry_or_null(&notices, struct relay_notice, link);
/* vulnerable build: refcount_inc() is missing */
complete_all(&claimed);
wait_for_completion(&dispatched);
```

참가자 thread가 `RQ_REGISTER` → `RQ_ARM`을 호출하고 `claimed` 상태를 기다린 후
`RQ_CANCEL`하면 list의 유일한 참조가 사라져 `kfree(notice)`가 실행된다. 그런데:

- worker의 로컬 `notice`는 다시 해제된 주소이다.
- 전역 `audit_notice`도 초기화되지 않아 `RQ_VIEW`와 `RQ_DISPATCH`가 같은 주소를 읽는다.

`struct relay_notice`는 정확히 320바이트이고 `finish` 콜백은 offset 48에 있다.

## 2. pipe overlap과 KASLR

Linux의 `struct pipe_buffer`는 이 커널에서 40바이트이다. 8-page pipe의 buffer table은
`8 * 40 = 320` 바이트이므로 방금 해제한 notice와 같은 slab slot을 재사용할 수 있다.

```c
pipe(pipefd);
fcntl(pipefd[1], F_SETPIPE_SZ, 8 * 4096);
splice(source, &offset, pipefd[1], NULL, 1, 0);
ioctl(fd, RQ_VIEW, &leaked);
```

첫 pipe buffer의 `ops` 포인터가 snapshot offset 16에 보인다. 런타임에:

```text
slide = leaked_ops - page_cache_pipe_buf_ops_static
```

를 계산해 모든 kernel gadget·symbol에 같은 slide를 더한다. `exploit.c`의
`PIPE_OPS_STATIC` 등은 배포된 고정 커널의 `vmlinux`/gadget 분석 결과이다.

## 3. msg_msg로 callback 변조

pipe를 닫아 320바이트 table을 다시 해제한다. System V message의 `msg_msg` 헤더는
48바이트이므로 272바이트 text를 보내면 전체 할당 크기가 320바이트가 된다.

```text
notice + 48 == msg_msg.text + 0
```

따라서 message text의 첫 qword에 pivot gadget을 넣으면 `notice->finish`가 바뀌다. 전송 후
`RQ_VIEW` offset 48이 pivot인지 확인하여 재할당 성공 여부를 검증한다.

## 4. heap 주소 누출과 ROP 스택

같은 message queue에 두 번째 272바이트 message를 보내면 첫 `msg_msg.m_list.next`가
두 번째 message의 kernel heap 주소를 가리킨다. 이 포인터는 여전히 `RQ_VIEW` snapshot
offset 0에서 읽을 수 있다. message 본문은 헤더 뒤 48바이트에 있으므로:

```text
rop_stack = second_msg_address + 48
```

를 얻는다. 두 번째 message를 receive/resend하며 자기 주소를 반영한 첫 qword가
안정화될 때까지 최대 8번 반복한다. ROP 본문은 다음이다.

```text
pop rdi ; ret
&init_cred
commit_creds
leave ; ret
```

## 5. dispatch stack을 통한 double pivot

`RQ_DISPATCH`는 사용자의 `struct rq_register { ticket, note }`를 kernel stack에 복사한 뒤
변조된 callback을 호출한다. 호출 시 전달되는 context는 고정 `1`이지만, 해당
커널의 pivot sequence는 이 호출 프레임에 남은 `ticket`/`note`를 이용할 수 있다.

```c
dispatch.ticket = pop_rsp_twice + slide;
dispatch.note   = rop_stack;
```

첫 callback pivot → dispatch metadata의 `pop rsp` → message body로 이어지며, ROP이 현재 process의
credential을 `init_cred`로 교체한다. `leave ; ret`로 원래 ioctl 흐름에 복귀하므로 같은
사용자 process가 root로 계속 실행되고 `/opt/challenge/flag.txt`를 읽을 수 있다.

## 파일 구성

- `exploit.c`: UAF, pipe leak, msg_msg reclaim, kernel ROP 전체
- `relayq.h`: 참가자 배포본과 동일한 ioctl ABI
- `Makefile`: x86-64 static ELF 빌드
- `exploit.prebuilt`: 검증된 x86-64 참조 ELF
- `send.py`: 로컬/원격 TCP shell 업로드 및 실행 헬퍼
