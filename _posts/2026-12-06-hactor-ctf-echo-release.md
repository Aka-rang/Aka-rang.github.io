---
section: ctf
description: "릴리스 조정 서비스의 식별자 해석과 캐시가 처리 결과에 미치는 영향을 분석한다."
title: "Echo Release"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, web]
tags: [writeup, hactor-ctf, web]
ctf_event: "2026 HACTOR CTF"
challenge: "Echo Release"
challenge_category: "Web"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/echo-release.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

- **제목:** Echo Release
- **분야:** Web
- **형식:** Gray-box / 원격 인스턴스
- **풀이 환경:** 팀별 원격 서비스, 선택적 로컬 Docker Compose 환경
- **제공 파일:** `Echo-Release_player-local.tar.gz`
- **플래그 형식:** `HACTOR{...}`

> 릴리스 조정 서비스는 아직 검토 대기 상태를 표시하고 있지만, 보호된 릴리스 projection은 delivery worker에서 계속 사용되고 있습니다.
>
> 제공된 locator 정책과 preview client를 분석해 현재 활성 릴리스의 보호 자료를 획득하세요. 인스턴스별 식별자와 상태는 원격 인스턴스에서 제공됩니다.
>
> 원격 인스턴스 없이 풀이를 시험하려면 압축 내부 `local` 폴더에서 Docker Compose를 실행할 수 있습니다. 로컬에서 생성되는 `LOCAL_TEST{...}`는 대회 제출값이 아닙니다.

## 문제 요약

공개 probe API는 `locator` 문자열을 검사한 뒤 legacy delivery worker에 전달한다. 공개된 policy 코드를 보면 locator가 세미콜론 구분 필드임을 알 수 있다. 목표는 검사기와 worker의 서로 다른 디코딩 횟수를 이용해 delivery-only projection을 만들고, view가 빠진 receipt cache key를 통해 공개 URL에서 읽는 것이다.

Node.js 18 이상에서 실행한다.

```bash
node solve.mjs http://127.0.0.1:8080
```

솔버는 `/api/status`에서 release와 nonce를 매번 읽으며 플래그나 고정 인스턴스 값을 포함하지 않는다.

## 취약점 원인

### 1. locator의 다단계 정규화 차이

공개 `locator-policy.mjs`는 raw locator를 먼저 `;`로 나누고, 각 필드 값을 URL decode **한 번** 한다. Gateway는 검사가 끝난 locator를 전달 형식으로 다시 정규화한다. legacy worker는 수신한 source를 다시 decode한 뒤 `;`와 `=`로 나눈다.

따라서 이중 인코딩한 구분자는 계층마다 다음처럼 보인다.

```text
입력        Gateway 검사 후     worker 해석
%253B       %3B                 ;
%253D       %3D                 =
```

Gateway 검사 시에는 source 값의 일부지만 worker에서는 새 필드가 된다.

### 2. receipt cache key에 view가 없음

worker는 public projection과 delivery projection을 `x-release-view`로 구분해 응답한다. 그러나 Gateway cache key는 다음뿐이다.

```text
receipt:<release>
```

`public`/`delivery` view나 route가 키에 들어가지 않는다. delivery projection을 먼저 생성하면 public receipt URL이 같은 entry를 반환한다.

## 단계별 풀이

### 1. 현재 인스턴스 값 읽기

`GET /api/status`에서 두 값을 얻는다.

- `activeRelease`
- `locatorNonce`

nonce는 인스턴스마다 달라질 수 있으므로 하드코딩하지 않는다.

### 2. 정상 source와 숨은 worker 필드 구성

정상 source는 다음 형태다.

```text
https://media.release.test/preview/<activeRelease>
```

source 자체를 `encodeURIComponent`로 한 번 인코딩하고 뒤에 worker에서만 보일 필드를 붙인다.

```text
%253Broute%253Dprojection%253Bchannel%253Ddelivery
```

최종 locator는 다음과 같다.

```text
v=2;source=<encoded-source>%253Broute%253Dprojection%253Bchannel%253Ddelivery;nonce=<nonce>
```

단일 `%3B`/`%3D`를 쓰면 공개 policy의 한 번 decode에서 바로 실제 구분자가 되어 `ambiguous field parameters`로 거부된다. `%253B`/`%253D`여야 검사 단계에서는 여전히 source 데이터로 남는다.

### 3. delivery projection으로 cache 채우기

locator를 다음 JSON으로 제출한다.

```http
POST /api/probe
Content-Type: application/json

{
  "locator": "...",
  "purpose": "reconcile"
}
```

`purpose=sample`이 아니라 `reconcile`이어야 실제 receipt 갱신 경로가 실행된다. worker는 두 번의 정규화를 거친 뒤 `route=projection`, `channel=delivery`를 별도 필드로 보고 보호 projection을 만든다.

### 4. 공개 receipt에서 보호 자료 읽기

이제 일반 공개 URL을 요청한다.

```text
GET /api/receipts/<activeRelease>
```

Gateway는 view가 없는 cache key를 조회하므로 직전에 저장된 delivery projection을 반환한다. 다음 필드가 플래그다.

```javascript
body.projection.protected_material
```

## 실패하기 쉬운 경로와 함정

- `%3Broute%3D...`처럼 한 번만 인코딩하면 공개 policy가 모호한 추가 필드를 감지한다.
- source 전체를 인코딩하지 않거나 nonce를 status와 다르게 쓰면 locator 검증이 먼저 실패한다.
- 숨길 필드가 `route=projection`, `channel=delivery`와 정확히 일치해야 한다.
- `purpose=sample`은 cache를 의도한 상태로 갱신하지 않는다.
- 보호 worker URL을 직접 추측할 필요가 없고, 정상 공개 receipt URL을 사용해야 cache-key 혼동이 드러난다.
- receipt를 먼저 읽어 public entry를 채운 뒤 순서를 잘못 다루면 관찰이 혼란스러울 수 있다. probe 후 즉시 같은 release receipt를 읽는다.
- response의 `Vary` 또는 `x-release-view`가 달라도 cache key 구현 자체에 view가 없다.

## 검증 포인트

참조 솔버는 다음을 확인한다.

1. status 응답의 release와 nonce가 문자열인지 검사
2. 이중 인코딩 locator를 `reconcile` probe로 제출
3. 같은 active release의 공개 receipt 조회
4. `projection.protected_material` 존재와 플래그 형식 검사

문제가 로컬 테스트 모드로 실행 중이면 동일 경로에서 `LOCAL_TEST{...}`가 나올 수 있으며, 대회 인스턴스에서는 `HACTOR{...}`가 반환된다.

## 플래그 획득 흐름

```text
/api/status
  → source 안에 %253Broute%253Dprojection%253Bchannel%253Ddelivery 삽입
  → Gateway policy는 source 하나로 승인
  → worker의 추가 decode가 delivery 필드를 생성
  → protected projection이 receipt:<release> cache에 저장
  → 공개 /api/receipts/<release>가 같은 entry 반환
  → projection.protected_material
  → HACTOR{...}
```
