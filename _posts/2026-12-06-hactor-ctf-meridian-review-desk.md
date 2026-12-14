---
section: ctf
description: "문서 검토 서비스에서 요청과 응답의 경계를 처리하는 방식을 분석하고 두 풀이가 갈라지는 지점을 짚는다."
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

[참조 풀이 코드 내려받기](/assets/files/hactor-ctf-2026/meridian-review-desk.zip) · 솔버와 실행 설명을 함께 담았다.

본문은 출제자 참조 풀이이며, 대회 후 확인한 [언인텐 풀이 비교](#unintended-solution)를 하단에 추가했다.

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

---

## 추가: 언인텐 풀이 비교 {#unintended-solution}

2026-12-06 작성한 비교 검토 자료를 바탕으로, 참가자 롸업과 출제자 참조 풀이의 차이를 정리했다. 여기서 ‘언인텐’은 규칙 위반이나 부정행위를 뜻하지 않는다. 출제자가 예상한 해법과 달리 제공된 서비스의 동작만으로 목표에 도달한 경로를 뜻한다.

**비교 대상은 2위 팀 롸업이며, 판정은 ‘신뢰도 높은 언인텐 단축 경로’다.** 검토자 봇의 Cookie를 미완성 내부 결과 요청에 결합해 캐시 병합과 JavaScript 실행 없이 결과를 회수한다.

### 원래 문제와 출제 의도

참가자는 문서를 등록하고 보호된 검토 작업을 요청한다. 공개 front는 HTTP/1.1과 h2c를 받아 공유 HTTP/1.1 origin 연결에 직렬화한다. 검토자 봇은 쿠키를 가진 브라우저로 문서를 방문한다. 내부 결과 API는 그 쿠키가 있는 요청이며 검토가 실행 중일 때만 결과를 돌려준다.

출제자 검수 자료의 의도 경로는 다음과 같다.

1. 봇이 가져올 정확한 gzip JavaScript 모듈 캐시 키와 ETag·연결 lease를 준비한다.
2. h2 경로 디코딩 또는 Expect: 100-continue 처리 차이로 공유 origin 응답 큐를 한 칸 어긋나게 한다.
3. 공격자 attachment의 HTTP 200 본문을 해당 모듈 캐시 키에 저장한다. 이 시점에는 application/octet-stream 및 nosniff 때문에 실행되지 않는다.
4. 바로 다음 정상 모듈의 HTTP 204 메타데이터를 같은 lease와 인접 sequence에서 받는다. front가 ETag 불일치를 계산하고도 거부하지 않아 공격자 본문과 정상 JavaScript MIME·ETag를 합친다.
5. 검토자 봇이 오염된 모듈을 import한다. 실행된 JavaScript가 검토 중 내부 결과를 읽어 문서 note에 기록한다.

즉, 의도한 마지막 관문은 **attachment 본문 + 인접한 정상 모듈 메타데이터의 잘못된 병합**이다. 출제자 문서에는 h2 경로 분할과 Expect 응답 큐 이동을 이 관문에 도달하는 두 진입 방식으로 기록했다.

근거: 출제자 최종 검수 문서의 의도 경로 설명(15–41행), 앞선 참조 풀이의 ‘취약점 원인’·‘단계별 풀이’, front의 캐시 병합 구현(298–335행).

### 2위 팀이 적은 실제 경로

2위 PDF는 캐시에 attachment를 넣어 보았지만 octet-stream/nosniff 때문에 실행되지 않았다고 먼저 적는다(1쪽). 최종 풀이에서는 캐시와 JavaScript 실행을 사용하지 않는다.

1. 공개 HTTPS 주소로 문서를 만들고 문서 ID를 받는다. 공격 단계는 별도의 토큰 선행 h2c TCP 연결로 보낸다. PDF의 실제 토큰은 공개되지 않았다.
2. h2의 :path에 퍼센트 인코딩된 공백·CRLF를 넣는다. front의 레거시 변환은 이를 디코딩한 뒤 HTTP/1.1 요청 줄에 넣어, origin에서 하나의 h2 요청을 여러 HTTP/1.1 요청으로 읽게 한다.
3. 만들어진 요청열에 검토 큐 등록 요청, 세 개의 /healthz 완충 요청, **헤더 값이 끝나지 않은 /api/internal/result 요청**을 놓는다. 검토 큐 등록 본문은 chunked 형식으로 끝내 다음 바이트가 새 요청으로 해석되도록 한다.
4. 검토자 봇이 문서를 방문할 때 생긴 요청 줄은 미완성 X-Pad 헤더 값에 흡수된다. 그 방문 요청의 Cookie 헤더는 내부 결과 요청의 헤더로 해석된다. 공격자가 검토자 쿠키 값을 알거나 직접 보내지 않아도 origin의 쿠키 검사와 활성 검토 조건이 충족되는 구조다.
5. 이후 공격자의 /healthz 요청이 공유 origin 응답 순서를 소비하면서 내부 결과 JSON을 받는다. PDF에는 참가자 실행 출력과 플래그가 기록돼 있고, 비교 검토 자료에 따르면 대회 DB에도 해당 팀의 해결 기록이 있다. 이 문서에는 플래그 원문을 옮기지 않았다.

요청 구성의 핵심은 “검토 큐 등록 → 완충 응답 → 미완성 내부 결과 요청 → 봇의 쿠키가 포함된 요청 → 후속 응답 회수”다. 이는 PDF 2–3쪽의 설명과 6쪽 setup_request·attempt 코드(105–153행)에 대응한다.

### 왜 언인텐인가

| 단계 | 출제자 검수 경로 | 2위 롸업 경로 |
| --- | --- | --- |
| 진입 취약점 | h2 디코딩 또는 Expect 처리로 HTTP 경계·응답 순서 어긋남 | h2 :path 디코딩으로 요청 경계 혼동 |
| 검토자 권한 사용 | 봇 브라우저가 오염된 JavaScript 모듈을 실행 | 봇 방문 요청의 Cookie가 위조된 내부 결과 요청에 결합 |
| 캐시 검증 | 정확한 gzip 키, attachment 200, 인접 204, lease·sequence, ETag 병합 필요 | 캐시 병합 단계 사용하지 않음 |
| 결과 반출 | JavaScript가 결과를 문서 note에 게시 | 공격자의 후속 /healthz가 결과 JSON을 받음 |

첫 HTTP 경계 결함은 출제 의도와 겹친다. 하지만 최종 플래그 획득은 출제자가 난이도 관문으로 삼은 캐시 병합·JavaScript import·note 게시 없이 끝난다. 따라서 **“h2 취약점은 인텐, 그 뒤의 결과 회수는 언인텐”**으로 분류한다.

소스도 이 판정을 뒷받침한다. front의 `requestTarget`은 비엄격 h2 경로에서 디코딩된 `URL.Path`를 사용하고 이를 HTTP/1.1 요청 줄에 넣는다(front 요청 변환 구현 135–141, 191–198행). origin은 Cookie가 검토자 값과 정확히 일치하는지 검사하고, 내부 결과는 활성 검토 중에만 반환한다(origin의 쿠키 검사·결과 반환 구현 208–209, 267–284행). PDF가 설명한 요청 결합은 이 두 조건을 공격자의 미완성 요청에 연결한다.

### 증거 수준과 한계

- 비교 검토에 사용된 자료: 2위 팀의 Meridian Review Desk 롸업 1–3·6–7쪽, 출제자 최종 검수 문서·배포 소스, 실제 제출·풀이 기록.
- 1위·3위의 Meridian 롸업은 출제자가 검수한 Expect/204 캐시 경로에 해당한다.
- 대회 문제 VM이 삭제돼 2위 스크립트를 동일 원격 환경에서 독립적으로 재실행하지 않았다. PDF의 실행 출력, 배포 소스 및 DB 해결 기록이 서로 부합하지만 실행 재현까지 끝낸 판정은 아니다.
- 이 문서의 메커니즘은 플랫폼 자체의 플래그 API 노출을 뜻하지 않는다. 해당 팀 전용 문제 인스턴스 안의 front·origin·봇 사이 요청 경계 문제다.
