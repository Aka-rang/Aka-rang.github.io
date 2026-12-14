---
section: ctf
description: "학사 포털의 학생 화면과 교무 화면에서 접근 권한을 확인하는 위치가 어떻게 다른지 살펴본다."
title: "캠퍼스 포털"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, web]
tags: [writeup, hactor-ctf, web]
ctf_event: "2026 HACTOR CTF"
challenge: "캠퍼스 포털"
challenge_category: "Web"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/campus-portal.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

- **제목:** 캠퍼스 포털
- **분야:** Web / Blackbox
- **풀이 환경:** 팀별 원격 서비스(참가자 배포 파일 및 로컬 환경 없음)
- **제공 파일:** 없음
- **플래그 형식:** `HACTOR{...}`

> 교육기관에서 사용하는 시험 및 학사 관리 서비스입니다.
>
> 대회 플랫폼에서 배정된 서비스에 접속해 플래그를 획득하세요.
>
> 필요한 체험 정보는 서비스 로그인 화면에서 확인할 수 있습니다. 배정된 서비스 외의 시스템은 문제 범위에 포함되지 않습니다.

## 문제 요약

학생용 학사 포털과 교무용 게시 업무가 같은 Next.js 애플리케이션에 들어 있다. 체험 학생 계정으로는 `/portal`만 보여야 하지만, 교무 화면의 권한 검사가 페이지 내부가 아니라 루트 Middleware에만 놓여 있다. 목표는 교무 게시 패킷에서 서로 분리된 인계 자료를 모아 정상 인수증 발급 API에 제출하는 것이다.

참조 솔버 실행:

```bash
python solve.py http://HOST:PORT
```

체험 계정이 바뀐 배포라면 `--username`, `--password`를 지정한다. 솔버는 공개 HTTP 응답만 사용하며 플래그나 서버 비밀값을 내장하지 않는다.

## 취약점 원인

서비스는 수정 전 Next.js 15.2.2를 사용한다. 외부 요청에 다음 헤더가 들어오면 프레임워크가 같은 Middleware의 재귀 호출로 오인해 Middleware 실행을 생략한다.

```http
x-middleware-subrequest: middleware:middleware:middleware:middleware:middleware
```

`/office` 계열 페이지의 역할 검사는 이 Middleware에만 있다. 반면 몇몇 `/api/office/*` API는 핸들러 안에서도 권한을 검사하므로 동일 헤더로 모두 열리지는 않는다. 취약점 하나로 플래그가 곧바로 반환되는 구조가 아니라, 열린 서버 렌더링 화면에서 유효한 업무 자료를 찾아야 한다.

## 단계별 풀이

### 1. 공개 기능과 미끼 경로 확인

체험 학생 계정으로 로그인하면 결과 ID와 `/api/results/{id}` 형태가 보인다. 인접 ID를 요청해도 시험명과 게시 상태 정도만 나오며 다른 학생의 점수는 나오지 않는다. 이것은 IDOR처럼 보이지만 최종 경로가 아니다.

학생 세션으로 `/office`를 요청하면 차단되지만, 위의 다섯 토큰 헤더를 추가하면 `200`과 교무 화면의 `__NEXT_DATA__`가 돌아온다. 한두 토큰만 넣는 헤더는 우회가 되지 않는다.

### 2. 게시 가능한 패킷 선택

`/office/packets`의 `__NEXT_DATA__`에서 `READY` 또는 `PUBLISHED` 패킷을 고른다. 목록의 이름만 추측하지 말고 실제 모델의 `id`/`packetId`를 사용한다.

```http
GET /office/packets
x-middleware-subrequest: middleware:middleware:middleware:middleware:middleware
```

### 3. 두 화면의 자료 결합

상세 화면 `/office/packets/<id>`에는 다음 값이 있다.

- 인쇄 대기 번호 `queueRef`
- 확정 인수증 행 목록
- 원장 검증값 `manifestDigest`

검증값은 `CONFIRMED` 행의 인수증 ID를 정렬하고 줄바꿈으로 연결한 뒤 SHA-256한 값이다. 화면의 값을 그대로 써도 되지만, 솔버는 잘못된 패킷 선택을 막기 위해 다시 계산한다.

인계 화면 `/office/packets/<id>/handoff`에는 다음 값이 따로 있다.

- `packetId`
- `revision`
- 서명된 `permit`

한 화면만으로는 발급 요청을 완성할 수 없다. `permit`도 다른 패킷이나 개정에서 가져오면 서버의 서명·범위 검증에 걸린다.

### 4. 정상 발급 경계 통과

두 화면의 값을 합쳐 다음 JSON을 보낸다.

```http
POST /api/print/receipts
Content-Type: application/json

{
  "packetId": "...",
  "revision": 3,
  "queueRef": "Q-...",
  "manifestDigest": "64-hex",
  "permit": "..."
}
```

API는 서명, 만료, 상태, 개정, 대기 번호와 원장 해시를 모두 검증한다. 성공 응답의 인수증 본문에서 `HACTOR{...}`를 얻는다.

## 실패하기 쉬운 경로와 함정

- 결과 ID를 바꾸는 것만으로는 타인의 점수나 인쇄 허가가 나오지 않는다.
- 관리자 로그인은 실제로 존재하지만 운영 비밀번호는 무작위이며 브루트포스 경로가 아니다.
- 짧은 `x-middleware-subrequest` 값은 우회가 되지 않는다.
- `/api/office/users`처럼 자체 역할 검사를 하는 API는 Middleware 우회 후에도 막힌다.
- `permit` 없이 헤더만 붙이거나, revision·digest를 변조하면 발급 API가 거부한다.
- 패킷 상세와 handoff를 서로 다른 패킷에서 섞으면 서명 범위가 일치하지 않는다.

## 검증 포인트

참조 솔버는 다음을 스스로 확인한다.

1. 체험 계정 로그인 성공
2. Middleware 우회로 패킷 페이지의 `__NEXT_DATA__` 획득
3. `READY`/`PUBLISHED` 패킷 선택
4. 확정 인수증 목록으로 `manifestDigest` 재계산
5. permit 공개 payload의 패킷 일치 확인
6. 인수증 발급 응답에서 플래그 형식 확인

## 플래그 획득 흐름

```text
체험 학생 세션
  → Next.js Middleware 우회
  → 게시 패킷 상세(queueRef, manifestDigest)
  → 인계 화면(revision, permit)
  → /api/print/receipts
  → HACTOR{...}
```
