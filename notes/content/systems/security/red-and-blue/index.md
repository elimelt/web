---
title: "Red and blue teaming"
category: Security
tags:
  - attacks
  - incident-response
date: 2026-12-30
authors:
  - elimelt
status: evergreen
description: "Fundamentals of offensive and defensive security: authorization, threat modeling, common ways into a system and their defenses, lateral movement, logging and detection, incident response, recovery, and purple team exercises."
---

These notes cover the fundamentals of attacking and defending computer systems. Each one describes a class of attack, the condition that makes it possible, the defenses that remove that condition, and the evidence the attack leaves. The examples are source code and configuration of open source software at named versions, published data, and incidents described in first-hand or official reports.

Testing a system requires written permission from its owner. [[systems/security/red-and-blue/authorization-and-scope|Authorization and scope]] covers what that permission has to contain, and the reference at the end lists places where practice is allowed.

The notes on [[systems/security/index|Linux security]] cover the kernel's own defenses: capabilities, namespaces, seccomp, security modules and runtime monitoring.

## Planning

1. [[systems/security/red-and-blue/authorization-and-scope|Authorization and scope of security tests]]: penetration tests, red, blue and purple teams, what an authorization letter specifies, and the relevant US and UK law.
2. [[systems/security/red-and-blue/trust-boundaries|Trust boundaries and threat modeling]]: privilege separation in OpenSSH, the STRIDE checklist of threats, and where a check has to run to be effective.
3. [[systems/security/red-and-blue/stages-of-an-intrusion|Stages of an intrusion]]: the 2017 Equifax breach by date, with the tactics of ATT&CK (a public catalog of attacker behavior) and the control that was missing at each stage.

## Initial access and prevention

4. [[systems/security/red-and-blue/attack-surface|Attack surface and information disclosure]]: open ports, error messages and response times that reveal which accounts exist.
5. [[systems/security/red-and-blue/injection|Injection]]: why concatenated input changes how a query is parsed, parameterized queries, and the same flaw in SQL, shells, HTML and language model prompts.
6. [[systems/security/red-and-blue/password-storage|Password storage and guessing]]: stored hash formats, slow and memory-hard hashes, online rate limits, and current NIST guidance.
7. [[systems/security/red-and-blue/phishing-and-passkeys|Phishing and passkeys]]: which authentication factors can be relayed, and why the signatures of passkeys (WebAuthn) cannot.
8. [[systems/security/red-and-blue/broken-access-control|Broken access control]]: IDOR, CSRF and SSRF, with the checks in Mastodon, PostgreSQL, Go, Gitea and Amazon's metadata service.
9. [[systems/security/red-and-blue/supply-chain|Software supply chain security]]: what lock files, signatures, records of how a package was built (provenance) and reproducible builds each detect.
10. [[systems/security/red-and-blue/vulnerability-prioritization|Prioritizing vulnerabilities]]: CVSS severity scores, the list of known exploited vulnerabilities kept by the US cybersecurity agency CISA, EPSS forecasts of exploitation, and the deadlines of CISA's Directive 26-04 for eight well-known vulnerabilities.

## After initial access

11. [[systems/security/red-and-blue/lateral-movement|Lateral movement]]: which sign-ins leave credentials behind, SSH certificates, a separate administrator password for each Windows machine (LAPS), and outbound filtering.

## Detection

12. [[systems/security/red-and-blue/log-analysis|Log analysis and correlation]]: what sshd, auditd, journald and CloudTrail record, session identifiers, and clock errors.
13. [[systems/security/red-and-blue/alerts-and-base-rates|Security alerts and the base rate fallacy]]: precision when intrusions are rare, thresholds, and honeytokens.

## Response and recovery

14. [[systems/security/red-and-blue/containment-and-eradication|Containment and eradication]]: when to contain at once and when to scope first, revoking credentials and sessions, evidence, and notification deadlines.
15. [[systems/security/red-and-blue/backups-and-recovery|Backups and recovery]]: immutable copies, how long to keep them when an intruder may go undetected for weeks (dwell time), and restore tests.
16. [[systems/security/red-and-blue/purple-team-exercise|A purple team exercise]]: what CISA's red teams did undetected, and testing one detection rule, written in the Sigma format, from log source to regression test.

## Reference

- [[systems/security/red-and-blue/reference|Security terms, practice environments and reading]]: definitions, the ATT&CK tactics, places to practice, and standards.
