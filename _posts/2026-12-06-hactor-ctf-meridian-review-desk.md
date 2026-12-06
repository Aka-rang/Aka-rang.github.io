---
title: "Meridian Review Desk"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, web]
tags: [writeup, hactor-ctf, web]
ctf_event: "2026 HACTOR CTF"
challenge: "Meridian Review Desk"
challenge_category: "Web"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/meridian-review-desk.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

- **제목:** Meridian Review Desk
- **분야:** Web
- **풀이 환경:** 팀별 원격 서비스, 동일 구성의 로컬 실행 환경 제공
- **제공 파일:** `Meridian-Review-Desk_v15_candidate.zip`
- **플래그 형식:** `HACTOR{...}`

> 문서를 등록하고 보호된 검토 작업을 요청하세요. 동일 구성의 로컬 실행 파일이 제공됩니다.
>
> 호환성을 위해 공개 edge는 HTTP/1.1과 평문 HTTP/2를 모두 받아 공유되는 HTTP/1.1 origin 연결로 직렬화합니다. 공유 모듈 캐시는 content-encoding 변형을 서로 분리해 보관합니다. 로컬 플래그는 동작 확인용이며 대회 제출값이 아닙니다.

## 문제 요약

리뷰 문서를 저장하는 origin 앞에 HTTP/1.1·h2c를 받는 자체 front와 응답 캐시가 있다. 리뷰 봇은 고정된 ES module을 가져와 문서를 검사한다. 목표는 front와 origin 사이의 **응답 경계 불일치**로 공격자 attachment body를 캐시에 넣고, 이어지는 정상 module의 메타데이터와 합쳐 실행 가능한 JavaScript로 승격시키는 것이다.

참조 솔버는 별도 패키지 없이 Python 표준 라이브러리만 사용한다.

```bash
python solve.py http://127.0.0.1:43214
```

## 취약점 원인

세 결함이 한 경로로 연결된다.

1. front가 origin의 `100 Continue` informational response를 최종 응답으로 취급한다.
2. origin HTTP/1.1 연결은 풀링되므로 실제 최종 응답이 다음 클라이언트 요청에 배정된다.
3. 캐시 재검증 로직이 같은 lease에서 인접한 응답을 병합할 때 ETag 불일치를 계산만 하고 거부하지 않는다.

마지막 결함 때문에 공격자의 body가 남은 상태에서 정상 module의 `Content-Type`, ETag 같은 메타데이터만 덮인다. attachment 단독 응답은 `application/octet-stream`, `nosniff`라 실행되지 않지만, 잘못된 병합 뒤에는 `application/javascript`가 된다.

## 단계별 풀이

### 1. 기준 모듈과 캐시 계약 확인

브라우저가 import하는 정확한 경로는 다음과 같다.

```text
/shared/review-note.mjs?channel=stable
```

정상 응답에서 ETag와 `X-Meridian-Lease`를 저장한다. 캐시는 content encoding별로 분리되므로 이후 공격은 리뷰 봇이 사용하는 `gzip, deflate` 변형에 맞춘다.

### 2. 실행될 attachment 만들기

`POST /api/docs`의 `script`에 다음 역할의 module을 넣는다.

1. 리뷰 문서 ID를 URL에서 얻는다.
2. 봇만 읽을 수 있는 `/api/internal/result`를 요청한다.
3. 반환된 결과를 공개 문서 note API로 전송한다.

문서 HTML에 직접 스크립트를 삽입하는 것이 아니다. 이 문자열은 attachment body로 저장되고 나중에 캐시된 module body가 된다.

### 3. `100 Continue`로 응답 큐 한 칸 밀기

문서 생성 요청에 다음 헤더를 붙인다.

```http
Expect: 100-continue
```

origin은 `100` 다음에 실제 `201 {"id":"..."}`를 보낸다. 취약한 front는 `100`을 현재 요청의 최종 응답으로 돌려주고 `201`을 origin 연결에 남긴다. 바로 이어 `/healthz`를 요청하면 그 요청이 문서 생성의 `201`을 받아 문서 ID를 알 수 있다.

### 4. attachment body를 module 캐시 키로 이동

이후 응답 큐는 다음처럼 움직인다.

| 클라이언트 요청 | front가 잘못 돌려주는 응답 | origin 연결 뒤에 남는 응답 |
| --- | --- | --- |
| `GET /attachments/<id>.bin` | 앞선 `/healthz`의 `200 ok` | attachment `200` |
| module 조건부 재검증 1 | attachment `200` | 정상 module의 `204` |
| module 재검증 2 | 정상 module의 `204` | 다음 정상 응답 |

첫 module 요청은 정확한 gzip cache key에 attacker body를 저장한다. 이때 MIME은 아직 octet-stream이다. 두 번째 재검증은 인접한 정상 `204`의 module 메타데이터를 읽는다. 취약한 ETag 검증기가 body 불일치를 무시해 attacker body와 정상 JavaScript MIME이 합쳐진다.

첫 조건부 요청에 기존 ETag와 lease를 넣어야 한다.

```http
Accept-Encoding: gzip, deflate
Cache-Control: no-cache
If-None-Match: <baseline etag>
X-Meridian-Lease: <baseline lease>
```

### 5. 리뷰 봇으로 실행

`POST /api/review`에 문서 ID를 보내면 봇이 정확한 gzip module key를 import한다. 캐시된 공격자 module은 봇의 활성 review 컨텍스트에서 내부 결과를 읽고 `/api/notes/<id>`에 기록한다. note를 polling하면 `HACTOR{...}`가 나타난다.

## 실패하기 쉬운 경로와 함정

- H2.CL, 일반적인 `Transfer-Encoding` 스머글링은 front에서 정규화되거나 거부된다.
- attachment body만 캐시에 넣으면 MIME이 octet-stream이고 `nosniff`라 Chromium이 실행하지 않는다.
- 연결을 닫아 새 origin lease를 받으면 메타데이터 병합 대신 정상 refetch가 일어난다.
- 응답을 하나 더 drain하면 sequence가 인접하지 않아 병합 조건이 깨진다.
- `identity` 또는 `br` 변형만 오염시키면 봇의 gzip cache key와 다르다.
- query를 뺀 비슷한 module 경로는 다른 캐시 키다.
- HEAD를 이용한 body-length shift는 고정된 405 응답 때문에 다음 헤더 중간에서 멈춘다.
- 문서 본문의 HTML 삽입, signed profile 변조, 내부 결과 직접 접근은 각각 별도 방어에 막힌다.

## 검증 포인트

참조 솔버는 각 경계를 다음처럼 판정한다.

- `/healthz` 요청이 문서 생성 `201`을 받았는지 확인
- attachment 요청이 밀려 있던 `ok`를 받았는지 확인
- 첫 module 재검증 body가 공격자 module이고 MIME은 octet-stream인지 확인
- 두 번째 재검증에서 같은 body가 JavaScript MIME으로 승격됐는지 확인
- 리뷰 후 note가 플래그 형식과 정확히 일치하는지 확인

이 경로는 타이밍 레이스가 아니라 같은 pooled origin 연결의 결정적인 response queue 상태를 사용한다.

## 플래그 획득 흐름

```text
Expect: 100-continue
  → origin response queue 1칸 어긋남
  → attachment body를 정확한 gzip module cache key에 저장
  → 인접 204의 정상 module metadata를 잘못 병합
  → 리뷰 봇이 공격자 module import
  → /api/internal/result를 문서 note로 전달
  → HACTOR{...}
```

참고로 동일한 핵심 캐시 invariant에 도달하는 h2 decoded-path 경로도 존재한다. 공개 솔버는 외부 의존성이 없고 v15에서 검증된 `Expect: 100-continue` 경로를 사용한다.
