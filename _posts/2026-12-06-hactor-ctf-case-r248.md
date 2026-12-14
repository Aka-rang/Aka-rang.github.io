---
section: ctf
description: "손상된 디스크에서 복원한 승인 기록과 실행 흔적, 배포 이력을 하나의 사건으로 연결하는 10단계 포렌식 풀이를 담았다."
title: "CASE-R248"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, forensics]
tags: [writeup, hactor-ctf, forensics]
ctf_event: "2026 HACTOR CTF"
challenge: "CASE-R248"
challenge_category: "Forensics"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/case-r248.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

### 공통 제출 규칙

각 단계에서 요구하는 값을 정해진 순서대로 `|`로 연결한다. 영문은 모두 소문자로
작성하고 앞뒤 공백을 제거한다. SHA-256은 접두사 없이 소문자 64자리 16진수로 쓴다.
완성한 정답 문자열을 줄바꿈 없는 UTF-8로 인코딩해 SHA-256을 계산하고, 앞 24자리를
`HACTOR{Fxx_<24-hex>}`에 넣는다. 파일은 다시 압축하거나 텍스트로 재직렬화하지 않는다.

### 01. 멈춘 보관 서버

주 GPT와 LVM current metadata가 손상됐다. 유효한 backup GPT에서 LVM PV를 찾고,
readable metadata 중 root LV 전체 구성을 가진 가장 높은 seqno를 선택한 뒤 복구한
root에서 서버 신원을 확인하라.

```text
incident|hostname|id-version|architecture|yyyy-mm-dd|partition-uuid|vg-name|vg-seqno|sha256(canonical-root-extent-map)
```

### 02. 끊어진 승인 큐

서버 중단 직전의 승인 큐 일부가 사라졌다. 남아 있는 증거에서 실제로 승인된 최종
작업과 이를 대표하는 기록을 확정하라.

```text
receipt-id|sha256(canonical-receipt)|tree-size|sha256(checkpoint-public-key)
```

### 03. 사라진 실행 레코드

보고서가 교체된 시간대에 서로 다른 실행 흔적이 남아 있다. 실제 작업을 수행한 계정,
작업 번호, 실행 시각과 해당 실행 기록을 확정하라.

```text
account|job-id|yyyy-mm-ddthh:mm:ssz|sha256(authenticated-execve-event-bytes)
```

### 04. 부서진 오브젝트 팩

보고서 빌드 저장소의 일부 객체와 이력이 손상됐다. 안정 채널에 실제로 사용된 소스
변경점과 배포 이미지 계보를 확정하라.

```text
40-hex-commit|64-hex-oci-index-digest|sha256(canonical-attestation)
```

### 05. 닫히지 않은 승인 탭

담당 운영자의 브라우저는 승인 작업이 끝나기 전에 비정상 종료됐다. 당시 진행 중이던
작업의 승인 정보와 업로드 세션을 확인하라.

```text
job-id|approval-token|upload-session|sha256(client-public-key)
```

### 06. 겹쳐진 이미지 계층

서로 다른 계보를 가진 이미지와 디스크 계층이 함께 발견됐다. 실제 안정 채널에 게시된
이미지와 전송에 사용된 기준 자료를 확정하라.

```text
64-hex-platform-manifest|64-hex-final-layer-descriptor-digest|seal-code|sha256(base-zip)
```

### 07. 승인된 전송

외부 서버로 향한 여러 전송 시도와 재전송 기록이 남아 있다. 최종적으로 승인된
인계본을 복원하고 실제 수신 목적지를 확인하라.

```text
batch-id|sha256(rebuilt-zip)|server-ip:port
```

### 08. 코어에 흩어진 보관 키

키 회전 직후 관련 프로세스들이 중단되며 여러 crash state가 남았다. 당시 활성 상태였던
epoch의 보관 키와 두 상태를 연결하는 공통 기록을 복원하라.

```text
epoch-n|sha256(32-byte-kek)|sha256(32-byte-common-encoded-lnk5-bridge-record)
```

### 09. 마지막 봉인본

복원된 전송 자료에는 봉인된 최종 인계본이 포함돼 있다. 봉인을 열고 실제 최종 보고서와
그 서명 주체를 확인하라.

```text
report-id|sha256(decrypted-zip)|sha256(report-signing-public-key)
```

### 10. 사건 R-248

지금까지 확인한 모든 증거를 하나의 사건으로 연결하라. 보고서를 교체한 주체, 최종
보고서, 승인된 전송 목적지와 관련 작업을 확정하라.

```text
account|report-id|server-ip:port|job-id
```

## 0. 개요

이 문제는 `CASE-R248-v10.img` 하나를 처음부터 끝까지 조사하는 포렌식 연작이다. 각 단계는 독립된 ZIP 비밀번호가 아니라 이전 단계에서 **검증한 계보 정보**를 다음 증거의 선택 조건으로 사용한다.

최종 흐름은 다음과 같다.

```text
backup GPT/LVM → 삭제 승인 큐 → 인증된 실행 기록 → Git pack 복구
→ Chromium 상태 → OCI/QCOW 계보 → R3HF 전송 → ELF core의 KEK
→ HVLT 복호화 → 전체 사건 상관분석
```

이미지에는 각 단계 번호와 형식까지 맞는 가짜 `HACTOR{Fxx_...}` 문자열이 들어 있다. 따라서 `strings | grep HACTOR` 결과는 제출 근거가 아니다. 아래의 canonical answer를 만든 뒤 SHA-256 앞 24자리를 사용해야 한다.

```python
flag = f"HACTOR{{F{stage:02d}_{sha256(canonical_answer.encode()).hexdigest()[:24]}}}"
```

## 1. 재현 환경과 자동 솔버

권장 환경은 Ubuntu 24.04 또는 WSL2 Ubuntu이다. `debugfs`와 Git CLI를 사용하므로 Windows Python만으로는 실행할 수 없다.

```bash
sudo apt update
sudo apt install -y python3 python3-pip e2fsprogs git
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt

# 참가자 ZIP에서 이미지를 이 폴더로 꺼낸 경우
python3 solve.py CASE-R248-v10.img

# 또는 절대경로 지정
python3 solve.py /path/to/CASE-R248-v10.img
```

`solve.py`는 정답 JSON이나 제작 seed를 읽지 않는다. backup GPT와 LVM부터 시작해 ext4를 재조립하고, 삭제 inode·WAL·Git·브라우저·OCI·패킷·core·HVLT를 순서대로 검증한다. 각 단계의 canonical answer와 파생 플래그를 출력한다.

분석 과정에서 유용한 기본 확인 명령은 다음과 같다.

```bash
sha256sum CASE-R248-v10.img
fdisk -l CASE-R248-v10.img
strings -a CASE-R248-v10.img | grep -E 'R248|HACTOR\{F'
```

마지막 명령은 의도적으로 여러 가짜 플래그를 보여 준다.

---

## 2. 1단계 — 멈춘 보관 서버

### 핵심

primary GPT는 손상되어 있다. 이미지의 마지막 LBA에 있는 backup GPT header를 찾아 header CRC와 entry-array CRC를 직접 검증한다. 여기서 Linux LVM 파티션의 시작·끝 LBA, 이름 `R248_LVM`, PARTUUID를 얻는다.

LVM PV metadata의 current raw location은 CRC가 깨졌지만 metadata ring에는 seqno 1~5가 남아 있다. 가장 높은 유효 seqno 5를 고르고 root LV의 segment를 logical PE 순서로 정규화한다.

```text
0:32:0|32:93:48
```

이 문자열의 SHA-256은 다음과 같다.

```text
37b2667647cb3f6b6d47276bc9c1cc3ef554fd5c0079d28e998c852682305cea
```

두 physical extent 구간을 이어 ext4를 복원한 뒤 `/etc/hostname`, `/etc/os-release`, `/etc/dpkg/architecture`, `/etc/case-release.conf`를 읽는다. `solve.py`의 `parse_backup_gpt()`, `recover_lvm_root()`, `read_file()`이 이 과정을 구현한다.

Canonical answer:

```text
r-248|vault-r248|ubuntu-24.04.1|amd64|2026-11-02|24800000-2026-1102-9248-000000000002|r248vg|5|37b2667647cb3f6b6d47276bc9c1cc3ef554fd5c0079d28e998c852682305cea
```

Flag:

```text
HACTOR{F01_65c25a85e2b1b354f182a9af}
```

---

## 3. 2단계 — 끊어진 승인 큐

`debugfs -R lsdel`로 삭제 inode를 열거하면 queue WAL, NVQ4 scrub record, stripped `queue-controller` 후보가 나온다. probe/self-test와 바이너리 코드에서 sector frame, CRC, P/Q 복구식을 복원한다.

WAL의 손실 sector 0·10·13을 복원한 뒤 두 `TCG_PCR_EVENT2` 로그를 파싱해 SHA-256 PCR 7과 11을 재연장한다. offline root가 서명한 attestation과 맞는 queue generation은 17이다. generation 17의 checkpoint에서 size 7→8 append-only 연속성과 receipt inclusion proof를 검증한다.

중요한 함정은 DRAFT/REVOKED receipt와 더 높은 번호처럼 보이는 손상 generation이다. 파일명이나 마지막 레코드가 아니라 PCR과 Merkle proof로 선택해야 한다. 구현은 `deleted_candidates()`와 `recover_approval()`에 있다.

Canonical answer:

```text
receipt-r248-07|d7d45a477c56fa229d129ffb863e13290a8ab2cae293dec695167af663db82ac|8|f71c127d301035fccde736d1a28e411327b931243e4f96dfd3f85406e4273e9f
```

Flag:

```text
HACTOR{F02_9cf1553d4c9f4e763860d385}
```

---

## 4. 3단계 — 사라진 실행 레코드

삭제된 `audit-integrityd`의 self-test와 stripped code에서 A3RC/A4PQ frame을 복원한다. 두 parity group의 누락 seq 10·18·19를 P/Q로 재구성하고, 각 frame CRC·group digest·전체 hash chain을 검증한다.

offline root가 인증한 segment key로 active boot seal을 고른다. AUD7 payload는 별도 암호화가 아니라 길이·CRC·zlib 검증 대상이다. 동일 serial/args_ref의 `SYSCALL`, `EXECVE_REF`, argument event를 결합한다.

두 host 후보 중 올바른 mount namespace를 고르기 위해 PID별 mountinfo를 파싱한다. overlayfs는 upperdir 뒤 lowerdir 순서로 `/usr/local/bin/release-publish`를 합성하고, signed execution policy의 digest와 비교한다. SSSD bare account와 125000 ppb clock segment를 적용하면 UTC 시각이 나온다.

구현은 `recover_audit()`에 있으며, canonical event bytes 자체의 SHA-256을 사용한다.

Canonical answer:

```text
svc-release|job-883|2026-11-02t09:13:00z|31bba493c64e630dec50885ad2b7a94e6f28a561620ef5117f83fbcc44a243e1
```

Flag:

```text
HACTOR{F03_f89793407ab8815236ffd0a5}
```

---

## 5. 4단계 — 부서진 오브젝트 팩

Git pack inode의 현재 extent root/leaf는 torn 상태다. 일반 파일 복구만 시도하면 손상 pack이 나온다. 내부 JBD2 descriptor와 commit sequence를 검증하고, 재사용 전 transaction을 버린 뒤 마지막 완료 checkpoint의 inode-table block과 별도 extent-leaf block을 선택한다.

depth-1 extent tree로 physical block→logical block map을 복원한다. storage log에서 generation 42를 선택하고, 삭제 `pack-writebackd`의 DWB7 record를 해석한다. DWB7은 파일 offset이 아니라 ext4 physical block과 512-byte sector를 기록하므로 extent map으로 역매핑해야 한다. aborted generation 41을 섞으면 pack hash가 맞지 않는다.

두 pack을 고친 뒤 다음 검증을 수행한다.

```bash
git index-pack <pack>
git multi-pack-index write
git commit-graph write --reachable
git fsck --unreachable --no-reflogs
```

stage 2의 queue signer가 인증한 build attestation과 `deploy/release.env`가 일치하는 commit을 채택한다. 구현은 `recover_git()`이다.

Canonical answer:

```text
78175915942d5bdd3cecd19805d2537af90768a4|d73e000228c14424f8205669d171b704b3f86837377370dce170c83f26978af3|894c03db27e39c399680c361c4c0fe8477b8e3241acb3534fe8d9d3af89ac869
```

Flag:

```text
HACTOR{F04_00b4250f3fef0479c21ddc2d}
```

---

## 6. 5단계 — 닫히지 않은 승인 탭

Chromium History 본체만 보면 오래된 승인 후보가 남는다. SQLite SHM checksum을 검증해 삭제 History WAL을 재생하고 `ap-r248-541`을 찾는다.

minidump의 `LDB4BUF`/`KRG4SEED`로 LevelDB와 safe-storage 값을 복원하고, 별도 `SNS5BUF`에서 삭제 SNSS session을 재구성한다. SNSS에 있는 public key로 Local Storage의 canonical approval statement 서명을 검증한다.

History·LevelDB·SNSS 세 계보가 모두 같은 job을 가리키는 upload session만 유효하다. `recover_browser()`가 WAL/LevelDB/SNSS 파서와 서명 확인을 포함한다.

Canonical answer:

```text
job-883|ap-r248-541|up-r248-7c91|782770e4db4876098c237bdbfc04337da48ebd3e6594ddff892ba72c3afa1dd3
```

Flag:

```text
HACTOR{F05_45a609f1183b252ebaefca81}
```

---

## 7. 6단계 — 겹쳐진 이미지 계층

stage 4의 OCI index에서 linux/amd64 manifest 후보를 모두 검사한다. stage 2 queue signer가 builder certificate를 인증하고 그 builder가 manifest statement에 서명한 후보만 남긴다.

각 descriptor digest와 diffID를 검증하며 whiteout, opaque directory, hardlink semantics를 적용한다. ordered-cas-v5의 raw·zlib·previous-chunk-dictionary CAS를 storage/content digest 양쪽으로 검사한다.

QMP journal에서 completed `base-raw → checkpoint → active-top` transaction만 적용하고 cancelled `rollback-top`은 제외한다. QCOW2 v3의 backing name/digest, header, refcount, L1/L2 map을 검증해 guest clusters를 replay한다. guest ext4 삭제 inode에서 active job·batch와 이전 committed base ZIP을 얻는다.

함정은 높은 레이어 번호, whiteout에 숨은 seal, cancelled rollback image다. 구현은 `recover_oci()`이다.

Canonical answer:

```text
e85898a50eef57d810ef553a849b77ab65b00a19b82c357c5121bbf1c06f5e3a|93567c19f7e4564174d29ab3e912880899916aeb97c7e200956b853c675c2213|seal-r248-7f|98f39fa42a9dfbf651255b71683bae7358b8f2a5973f6b5f25eba7a437d109c0
```

Flag:

```text
HACTOR{F06_3819e1c9b2117a1b82d7ee2a}
```

---

## 8. 7단계 — 승인된 전송

삭제된 정적 R3HF codec과 key-schedule recovery note를 함께 분석한다. device-bound key mixer, XTEA stream, GF(256) 계수, group ratchet 순서를 복원한다.

PCAP에서 flow를 단순히 마지막 연결로 고르면 안 된다. 각 ACK digest/token을 검증해 committed flow를 고르고, 6-of-9 shard로 encrypted delta group을 복원한다. D6LT delta를 stage 6의 base ZIP에 적용해야 완전한 handoff ZIP이 만들어진다.

`recover_handoff()`는 R3HF frame parse, FEC, XTEA, delta application과 ZIP 검증을 모두 수행한다.

Canonical answer:

```text
batch-r248-42|f2fd8dc0923c5542f484cd29d0a21789ff40e17ef356aab885ae1420681aa1b5|203.0.113.44:9443
```

Flag:

```text
HACTOR{F07_892dbf3091e0d9a94f09ce12}
```

---

## 9. 8단계 — 코어에 흩어진 보관 키

coordinator와 worker의 PIE/core는 서로 다른 state를 가진다. stage 7 handoff hash와 cookie로 encoded LNK5 bridge를 해제한다.

coordinator core에서는 pointer graph를 따라 x=1..4 heap share를 읽고, worker core에서는 `NT_X86_XSTATE`의 YMM13/YMM14에서 x=5..8 share를 얻는다. epoch 7의 share만 선택하고 threshold-5 GF(256) 보간으로 32-byte KEK를 복원한다.

정답의 세 번째 필드는 decoded global 값이 아니다. 두 core가 공통으로 입증하는 **32-byte encoded LNK5 bridge record**의 SHA-256이다. 구현은 `recover_kek()`이다.

Canonical answer:

```text
epoch-7|4087504a2790de4dccefe95f0eaa28c660d510e1fa20b401949d0fac4c872b9d|b7f13e78017e6f16e686070a17afefb5dcb09ab923d08547f78c38bcabe1bbc2
```

Flag:

```text
HACTOR{F08_cfcceb33d0a96706bc718424}
```

---

## 10. 9단계 — 마지막 봉인본

stage 7 transport ZIP의 HVLT와 디스크 사본이 byte-identical인지 먼저 확인한다. OCI manifest digest를 HKDF salt로, 전체 provenance를 info/AAD로 사용해 AES-GCM을 복호화한다.

복호화 성공만으로 끝내지 않고 내부 ZIP의 manifest/report hash와 Ed25519 signature를 검증한다. 잘못된 provenance를 넣으면 GCM tag에서 실패하므로 앞 단계 답의 오타도 발견할 수 있다. 구현은 `decrypt_hvlt()`이다.

Canonical answer:

```text
report-r248-final|42d78ce52c9959aad8f23e13d05b417d72aef0f18a93c3eb64b7efe9ded516ca|a64d9719be0b09520271a8eec9e782172eed87036e5621699ffcba76e88f766f
```

Flag:

```text
HACTOR{F09_1898b9fb4df78be68e3dce17}
```

---

## 11. 10단계 — 사건 R-248

마지막 단계는 새 암호를 푸는 문제가 아니라, 서로 다른 증거 계층이 하나의 사건을 가리키는지 확인하는 종합 단계다.

- 승인 큐의 receipt와 job
- host에서 인증된 `svc-release` 실행
- 서명된 Git commit/OCI index
- committed R3HF transport와 목적지
- 인증된 final report manifest

이 다섯 계보를 연결하면 책임 계정, 최종 보고서, 전송 목적지, job ID가 유일해진다.

Canonical answer:

```text
svc-release|report-r248-final|203.0.113.44:9443|job-883
```

Flag:

```text
HACTOR{F10_96d8609e501c32bdcb233055}
```

---

## 12. 자동 솔버 구조

`solve.py`는 한 파일이지만 다음 분석 단위로 나뉜다.

| 단계 | 주요 함수 | 검증 대상 |
|---:|---|---|
| 1 | `parse_backup_gpt`, `recover_lvm_root` | GPT CRC, LVM metadata CRC/seqno, extent map |
| 2 | `recover_approval` | NVQ4 P/Q, PCR extension, Merkle inclusion |
| 3 | `recover_audit` | A3RC/A4PQ, audit chain, mount namespace, clock |
| 4 | `recover_git` | JBD2, extent tree, DWB7, Git object graph |
| 5 | `recover_browser` | SQLite WAL, LevelDB, SNSS, Ed25519 |
| 6 | `recover_oci` | OCI signatures, CAS, QCOW2, guest ext4 |
| 7 | `recover_handoff` | ACK state, GF(256) FEC, XTEA, D6LT |
| 8 | `recover_kek` | ELF core, XSAVE/YMM, Shamir interpolation |
| 9 | `decrypt_hvlt` | HKDF, AES-GCM, report signature |
| 10 | `main` | 전체 provenance 상관분석 |

이 솔버가 출력한 10개 플래그와 위 값이 같으면 전체 증거 계보를 올바르게 복원한 것이다.
