<div align="center">
  <img width="200" height="200" alt="image" src="https://github.com/user-attachments/assets/ff9368bb-a2bf-4235-b936-4562ffbcd2a1" />
</div>

<h1 align="center">
  📽 CINEMA MANAGEMENT SYSTEM (CMS)
</h1>

<h3 align="center">✨ A cinema management system with real-time booking and online payment integration</h3>

<p align="center">
  A full-stack cinema management system that supports real-time seat reservation, secure online payment integration, and efficient theater operations. The platform covers end-to-end management of movies, showtimes, bookings, and customer interactions.
</p>

<div align="center">

  [![Build Status](https://img.shields.io/badge/PASSING%20-%20green?style=for-the-badge&label=BUILD&color=brightgreen)](https://github.com/thanhnhat23/PBL3_Cinema-Management)
  [![License: MIT](https://img.shields.io/badge/MIT%20-%20yellow?style=for-the-badge&label=License&color=yellow)](https://opensource.org/licenses/MIT)
  [![VNPAY](https://img.shields.io/badge/VNPAY%20-%20blue?style=for-the-badge&label=Payment&color=blue)](https://vnpay.vn)
  [![MOMO](https://img.shields.io/badge/Momo%20-%20blue?style=for-the-badge&label=Payment&color=%23e01f76)](https://www.momo.vn/)

</div>

WEBSITE DEMO: https://milkywayyy.me

---

## 📷 Preview

- *Modern ticket booking interface with Glassmorphism effects.*

#### 💻 DESKTOP
<div align="center">
  <img width="1000" height="500" alt="image" src="https://github.com/user-attachments/assets/571ac648-b4a2-449e-b398-8c131821cc46" />
</div>

#### 📱 MOBILE
<div align="center">
  <img width="400" height="800" alt="image" src="https://github.com/user-attachments/assets/7f006fe9-2ca3-49cc-a5eb-e153bd8eda3b" />
</div>

---

## 🚀 Key Features
* 🌐 **Multi-Language Support**: Fully localized user interface (English, Vietnamese & Japanese) integrated client-side using i18next middleware.

* 💺 **Real-Time Seat Reservation**: Active lock state (5-min TTL) synchronized across all buyers through WebSockets.

* 💳 **Dual Payment Gateways**: Seamless checkout supporting both VNPAY and MoMo with IPN endpoints.

* 🤖 **AI Chatbot Assistant**: Integrated Google Gemini LLM for intelligent answers, movie lookups, and scheduling recommendations.

* 🎫 **Coupon & Voucher Engine**: Fully-managed discount coupon engine supporting percentage or flat-rate deductions.

* 🍿 **Snack & Retail Inventory**: Dynamic management of snack orders and ingredient/product stocks updated automatically on checkout.

* 📧 **Email Notifications**: Automated, professionally-styled HTML receipts sent to customers upon ticket confirmation via Resend.

* 🔄 **Automated TMDB Sync**: Background worker automatically updates movie metadata, cast members, and trailers from The Movie Database (TMDB).

---

## 📊 Booking performance

### From seat selection to payment

We ran **nine bursts of 1,000 simulated users** across ten showtimes. Each burst started with the seat map and used a different mix of browsing, holds and checkout. MySQL and Redis checks covered 3,900 orders. MoMo and VNPAY were simulated locally.

| Per 1,000 users | Orders | Payment attempts | Map to confirmation, p95¹ |
|---|---:|---:|---:|
| Browsing | 100 | 80 | 19.45 s |
| Mixed | 450 | 400 | 8.78 s |
| Checkout surge | 750 | 700 | 43.43 s |

¹ Median of three runs per profile. Mixed bursts took 8.38–33.41 s overall. Separate replay tests exposed inconsistent payment and booking states when contradictory callbacks arrived. [See timings, resource usage and counterexamples](server/Bench/WORKLOADS.md).

### Seat contention before payment

**1,000 connected users competed for one seat.** Across 20 rounds and 20,000 requests, exactly one user secured the seat in each round. MySQL confirmed all 20 winning bookings.

| Scenario with 1,000 users | Result | p95 latency |
|---|---|---:|
| Load a 100-seat map | 452 requests/s | 1.94 s |
| Compete for the same seat | 1 hold per round | 1.37 s |
| Hold and book different seats across 10 showtimes | 1,000 verified orders | 4.72 s |
| Submit orders for one seat directly to the API | 1 booking, 999 conflicts, 0 server errors | 2.40 s |

*Local burst test with .NET 10, MySQL and Redis. Seat timings start after room entry and end before payment.*

<details>
<summary>Known limits, test setup and results</summary>

Some clients timed out when all 1,000 joined at once. The measured run staggered room entry. The original booking API accepted 12 orders for one seat. After the fix, a conditional MySQL update lets only one order claim the seat, even if clients skip the Redis hold step.

[Before and after the fix](server/Bench/README.md) · [JSON results](server/Bench/results.json)

</details>

---

## 🧠 Technical Highlights
* ⚡ **Scalable WebSockets**: The SignalR real-time messaging layer is configured with a Redis Backplane to support horizontal scaling across multiple application nodes under heavy concurrency load.

* 🔄 **Atomic Resilient Seat Locking**: Uses Redis transaction routines and Lua script evaluations to atomically clear locks on socket disconnects (OnDisconnectedAsync), but prevents lock removals if seats have been verified as Pending payment in MySQL.

* 🗄️ **Polyglot Persistence (Multi-DB Architecture)**:

  * **MySQL (ACID relational database)**: Preserves transactional ticket orders, invoices, and user states.

  * **MongoDB (Document database)**: Handles chatbot logs and movie reviews.

  * **Redis (In-memory storage)**: Manages distributed locks, token caching, and prompt context indexes.

* 🏗️ **Modular Clean Architecture**: Standard separation of concerns (Controllers, Services, Data models, Infrastructure) ensuring payment gateway providers or background workers can be replaced or updated modularly.

* 🐳 **Cloud-Ready DevOps Pipeline**: Multi-stage Docker builds orchestrate the frontend, backend, database servers, and caches. Deployment scripts (docker.sh and docker.ps1) handle setup and boot dependencies automatically.

---

## 🛠 Tech Stack

### Frontend
<p align="left">
  <a href="https://skillicons.dev">
    <img src="https://skillicons.dev/icons?i=nextjs,react,tailwind,ts" />
  </a>
</p>

### Backend & Infrastructure
<p align="left">
  <a href="https://skillicons.dev">
    <img src="https://skillicons.dev/icons?i=dotnet,mysql,mongodb,redis,docker" />
  </a>
</p>

*   **Other technologies:** SignalR (Real-time), Cloudinary (Media storage).

---

## 🏗 System architecture
The project is designed using a **Clean Architecture** model combined with **Monolith** architecture (which tends to separate services) to ensure scalability and ease of maintenance.

```mermaid
graph TD
    User[User] --> NextJS[Frontend - Next.js]
    NextJS --> API[Backend API - ASP.NET Core]
    API --> MySQL[(MySQL - Main Data)]
    API --> Mongo[(MongoDB - Chat & Reviews)]
    API --> Redis[(Redis - Seat locks & cache)]
    API --> VNPAY[VNPAY Gateway] & MOMO[MOMO Gateway]
    API --> Gemini[Google Gemini AI]
```

---

## 🚀 Quick installation guide

### 1. Clone project
```bash
git clone https://github.com/thanhnhat23/PBL3_Cinema-Management.git
```

### 2. Configure the environment
Create a file named `appsettings.json` in the `server/CinemaAPI` directory and fill in the following information:
*   ConnectionStrings (MySQL & MongoDB)
*   VNPAY Config (TmnCode, HashSecret)
*   API Keys (Gemini, TMDB, Cloudinary)

### 3. Run the application
**Backend:**
```bash
cd server/CinemaAPI
dotnet restore
dotnet run
```
**Frontend:**
```bash
cd client
npm install
npm run dev
```

---

## 👥 Implementation team
This project was carried out by the **PBL3 - Cinema Management** student group:
*   **Lương Thanh Nhật (ルオン・タイン・ニャット):** Leader, Frontend Developer (UI/UX, State Management, Real-time Seat Map), Backend Developer
*   **Nguyễn Thị Nghĩa (グエン・ティ・ギア):** Backend Developer (API Design, Database, VNPAY Integration), Database design and optimization.

---
*Thank you for your interest in our project! If you found it helpful, please give us a ⭐!*
