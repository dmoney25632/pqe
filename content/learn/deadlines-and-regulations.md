---
title: "Deadlines and regulations"
description: "The dates that matter: NIST IR 8547's 2030/2035 transition, US federal requirements, the NSA's CNSA 2.0 timeline, the EU roadmap and the UK NCSC milestones, and what they mean for companies that aren't governments."
order: 7
level: intermediate
---

For years, post-quantum migration was "something to plan for". It now has dates attached. Governments have published timelines that will ripple through procurement, compliance frameworks and vendor roadmaps, which means they affect private companies that sell to governments, operate critical infrastructure, or simply use products from vendors who do.

This article summarises the main ones as of **December 2026**. Regulations change: always check the primary source before making a compliance decision. Nothing here is legal advice.

## The big picture

```
 2024 ─── FIPS 203 / 204 / 205 published (Aug)
 2025 ─── CNSA 2.0: prefer PQ for software/firmware signing, browsers/servers/cloud
          EU Coordinated Implementation Roadmap published (June)
 2026 ─── EU: member states start transition & national plans by end of 2026
          CNSA 2.0: networking equipment should prefer PQ
          NIST IR 8547 finalised (Oct)
 2027 ─── CNSA 2.0: new NSS acquisitions must be compliant from 1 Jan 2027
          CNSA 2.0: operating systems should prefer PQ
 2028 ─── UK NCSC: discovery & initial plan complete
 2030 ─── NIST: quantum-vulnerable public-key algorithms DEPRECATED
          US federal: PQ key establishment for the most sensitive systems (31 Dec)
          EU: high-risk / critical use cases migrated (end of 2030)
          CNSA 2.0: software/firmware signing & networking exclusively PQ
 2031 ─── UK NCSC: highest-priority migration complete
          US federal: PQ signatures for the most sensitive systems (31 Dec)
 2033 ─── CNSA 2.0: browsers/servers/cloud, OS, niche & legacy exclusively PQ
 2035 ─── NIST: quantum-vulnerable public-key algorithms DISALLOWED
          US NSM-10 goal; all NSS quantum-resistant; UK & EU "as far as feasible"
```

## United States

### NIST IR 8547: the transition timeline

NIST Internal Report 8547, *Transition to Post-Quantum Cryptography Standards*, was finalised in **October 2026** after a November 2024 draft. It is the reference for US federal agencies and, through FIPS 140 validation and procurement, much of the commercial market. Its core rule is simple:

| Algorithms | After 2030 | After 2035 |
|---|---|---|
| RSA, Diffie-Hellman, ECDH, ECDSA, EdDSA (key establishment and signatures) | **Deprecated** (usable only if the data owner accepts the risk) | **Disallowed** |

This applies at **every key size**: unlike past transitions, moving from RSA-2048 to RSA-4096 doesn't buy extra time, because the threat is structural.

Other points in IR 8547 worth knowing:

- **Hybrid key establishment** stays usable: IR 8547 says a hybrid (composite) key-establishment technique can be FIPS 140-validated as long as at least one input comes from an approved scheme such as ML-KEM, even if the other input is disallowed. It also names **ML-KEM-768** as the recommended default parameter set. SP 800-227 gives guidance on KEMs and combiners.
- It uses the five **security categories** (AES-128 … AES-256 equivalents) to describe post-quantum parameter strength. AES (all key sizes), SHA-256 and up, and SHA-3 remain acceptable.
- It explicitly recognises the **harvest-now-decrypt-later** risk as the reason key establishment is the more urgent migration.

Separately from IR 8547, NIST has announced that **SHA-1** will be retired for all uses by **31 December 2030**, and its draft SP 800-131A Rev. 3 proposes retiring the 224-bit hashes (SHA-224, SHA-512/224, SHA3-224) on the same date.

### Federal agencies: EO 14412 and OMB M-26-15

The **National Security Memorandum 10** (NSM-10, May 2022) set the goal of mitigating quantum risk across US federal systems "as much as feasible" by **2035**, and required agencies to inventory their cryptography. The **Quantum Computing Cybersecurity Preparedness Act** (December 2022) put inventory and migration planning into law.

In June 2026, **Executive Order 14412** (*Securing the Nation Against Advanced Cryptographic Attacks*) and the OMB memorandum **M-26-15** (*Execution of the Migration to Post-Quantum Cryptography*) tightened this into dated requirements for the most sensitive federal systems:

- **Post-quantum key establishment** by **31 December 2030**.
- **Post-quantum signatures** by **31 December 2031**.

M-26-15 also required agencies to submit PQC migration plans (due October 2026) and does not cover national security systems, which follow CNSA 2.0.

Agencies feed these requirements into contracts, so vendors selling software and cloud services to the US government should expect to be asked for post-quantum roadmaps and cryptographic inventories.

### NSA CNSA 2.0: national security systems

The NSA's **Commercial National Security Algorithm Suite 2.0** (first published September 2022) governs **National Security Systems** (NSS): classified systems, military systems and their suppliers. It's stricter than NIST in two ways: it specifies **which parameter sets** are allowed, and it expects **pure** post-quantum algorithms as the end state.

**Algorithms:**

| Purpose | CNSA 2.0 algorithm |
|---|---|
| Key establishment | ML-KEM-1024 |
| Signatures | ML-DSA-87 |
| Software & firmware signing | LMS or XMSS (stateful hash-based) |
| Symmetric encryption | AES-256 |
| Hashing | SHA-384 or SHA-512 |

**Timeline** ("prefer" = support and prefer CNSA 2.0 by this date; "exclusive" = use only CNSA 2.0 by this date):

| Category | Prefer by | Exclusive by |
|---|---|---|
| Software and firmware signing | 2025 | 2030 |
| Web browsers, servers, cloud services | 2025 | 2033 |
| Traditional networking equipment (VPNs, routers) | 2026 | 2030 |
| Operating systems | 2027 | 2033 |
| Niche equipment (constrained devices, large PKI) | 2030 | 2033 |
| Custom applications and legacy equipment | — | Replace or update by 2033 |

From **1 January 2027**, new NSS equipment and software acquisitions are expected to be CNSA 2.0 compliant, and the goal is for **all NSS to be quantum-resistant by 2035**.

Even if you don't sell to the defence sector, CNSA 2.0 matters because hardware and OS vendors build to it: it's why you'll see `SecP384r1MLKEM1024` TLS groups and "CNSA 2.0" security policies on cloud load balancers.

## European Union

In **June 2025**, the EU member states, through the NIS Cooperation Group, published a **Coordinated Implementation Roadmap** for the transition to post-quantum cryptography, following a European Commission recommendation in 2024. Its milestones:

| By end of | Milestone |
|---|---|
| **2026** | All member states have started transitioning: national strategies, inventories, awareness, and engagement with industry and supply chains |
| **2030** | High-risk use cases and critical infrastructure migrated to post-quantum cryptography (and quantum-safe software/firmware updates by default) |
| **2035** | Migration completed for as many systems as feasible, including medium-risk use cases |

The roadmap is coordinating guidance rather than a regulation in itself, but it links to existing law: **NIS2** requires "state of the art" security measures, and **DORA** requires financial entities to manage ICT risk including cryptography. Expect national regulators to read post-quantum readiness into those obligations.

National agencies add their own guidance. Germany's **BSI** and France's **ANSSI** have for several years recommended **hybrid** schemes during the transition and have historically favoured conservative parameters (for example ML-KEM-1024, and also FrodoKEM or Classic McEliece in BSI's guidance). The Netherlands, Spain and others have published migration handbooks.

## United Kingdom

The UK's **National Cyber Security Centre** (NCSC) published migration timelines in **March 2025**:

| By | Milestone |
|---|---|
| **2028** | Define migration goals, complete a full discovery (inventory) exercise, build an initial plan |
| **2031** | Complete early, highest-priority migration activities; refine the plan |
| **2035** | Complete migration to post-quantum cryptography across all systems, services and products |

The NCSC recommends ML-KEM and ML-DSA (and SLH-DSA where appropriate), and is generally comfortable with hybrids as a transition measure while noting the added complexity.

## Other jurisdictions and sectors

- **Canada** published a roadmap for federal systems with similar milestones (high-priority systems by 2031, the rest by 2035).
- **Australia's** Signals Directorate (ASD) has taken one of the most aggressive positions, advising organisations to stop using traditional asymmetric cryptography by the **end of 2030**.
- **Financial services**: payment networks, card schemes and banking regulators are building post-quantum expectations into their standards; the G7 Cyber Expert Group has published statements urging financial institutions to plan. Expect auditors to ask about cryptographic inventories.
- **Telecoms**: GSMA's Post-Quantum Telco Network Taskforce has published guidance for mobile operators.

## What this means if you're not a government

Most companies aren't directly bound by NIST IR 8547 or CNSA 2.0. They'll still feel them:

1. **Through customers.** Government agencies, defence contractors, banks and critical-infrastructure operators will push requirements down their supply chains. "Do you have a cryptographic inventory?" and "What's your PQC roadmap?" are already appearing in security questionnaires.
2. **Through vendors.** Cloud providers, OS vendors and hardware makers are aligning to these dates. Old algorithms will be removed from defaults and eventually from products, as happened with TLS 1.0 and SHA-1.
3. **Through FIPS validation.** If you use FIPS 140-validated modules, their allowed algorithm lists will follow IR 8547.
4. **Through "state of the art" obligations.** Regulations like NIS2, DORA and data-protection law require appropriate security; as post-quantum options become standard, not using them becomes harder to justify for sensitive data.

The practical response is the same regardless of jurisdiction:

- Build a **cryptographic inventory** now (`npx -y pqe-cli scan --cbom -o cbom.json` produces a CycloneDX Cryptography Bill of Materials for a repository).
- Turn on **hybrid key exchange** wherever it's available (see [Hybrid cryptography](hybrid-cryptography)).
- Make your systems **crypto-agile**, so the next swap is a configuration change.
- Write a **dated roadmap** that lines up with 2030 for key establishment and sensitive systems, and 2035 for everything else.

The [migration playbook](migration-playbook) walks through each step.

## A note on certainty

Dates in government guidance are a mixture of hard requirements (FIPS deprecation, procurement rules) and goals. They can move, in either direction: quantum hardware progress or a cryptanalytic surprise could bring them forward. Planning to the earlier milestones (2030 for anything sensitive) gives you margin either way.

> **Key takeaways**
>
> - **NIST IR 8547** (final, October 2026): quantum-vulnerable public-key algorithms are **deprecated after 2030** and **disallowed after 2035**, at all key sizes.
> - **US federal**: the most sensitive systems need PQ key establishment by **end of 2030** and PQ signatures by **end of 2031**; overall goal 2035.
> - **CNSA 2.0** (national security systems): ML-KEM-1024, ML-DSA-87, AES-256, SHA-384/512, LMS/XMSS; exclusive use from **2030–2033** depending on product type.
> - **EU**: start by end of 2026, high-risk systems by **2030**, as much as feasible by 2035. **UK NCSC**: discovery by 2028, priorities by 2031, done by 2035.
> - Even if you're not regulated directly, customers, vendors and auditors will bring these dates to you. Start with an inventory.

**Next:** [Migration playbook](migration-playbook).
