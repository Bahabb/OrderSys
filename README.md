# Order Processing Distributed System

A production-like distributed order-processing system demonstrating bottleneck identification, caching optimization, and performance tuning under load.

## Problem Statement

Most developers understand that caching improves performance. Few have actually instrumented a system from scratch, identified *where* the bottleneck lives, and measured the impact of a fix with real data.

This project shows the full workflow:

1. **Design** a distributed system with documented trade-offs
2. **Build** a multi-container deployment that mimics production constraints
3. **Load test** to identify the real bottleneck (not the assumed one)
4. **Optimize** based on data, not intuition
5. **Measure** the improvement with before/after metrics

## What This Demonstrates

### System Design Thinking
- High-Level Design (HLD) and Low-Level Design (LLD) documentation before implementation
- Component responsibilities and architectural trade-offs
- Fault tolerance reasoning (replicas, load balancing, persistence)
- Identification of single points of failure and mitigation strategies

### Load Testing & Bottleneck Analysis
- Writing realistic k6 load tests that simulate user behavior
- Using metrics to identify which layer fails first (database, cache, load balancer)
- Understanding the difference between assumed and actual bottlenecks
- Measuring performance impact with statistical rigor (p95 latency, throughput, error rates)

### Caching Strategy & Trade-Offs
- Implementing cache-aside (lazy-loading) pattern
- TTL-based expiration vs. active invalidation
- Understanding staleness trade-offs for read-heavy vs. real-time systems
- Connection pooling and query optimization as secondary fixes

### Production Architecture Concepts
- Load balancing with round-robin distribution
- Horizontal scaling (replicas) vs. vertical scaling
- Persistence and failure recovery
- Resource constraints and bottleneck propagation

## Architecture

```
Client
  ↓
Nginx (Load Balancer - Round-robin across replicas)
  ↓           ↓
FastAPI-1   FastAPI-2 (Identical replicas for fault tolerance)
  ↓           ↓
  Redis Cache (In-memory store for hot data)
  ↓
PostgreSQL (Persistent source of truth)
```

**Components:**
- **Nginx:** Distributes traffic evenly across FastAPI replicas using round-robin
- **FastAPI Replicas (x2):** Application layer handling business logic, validation, and orchestration
- **Redis:** In-memory cache for frequently accessed orders (30-second TTL)
- **PostgreSQL:** Persistent relational database for all order records

## Key Design Decisions

| Decision | Choice | Reasoning |
|----------|--------|-----------|
| Load balancing | Round-robin | Stateless, predictable distribution. Replicas are identical, so even distribution is optimal. |
| Number of replicas | 2 | Minimum for meaningful fault tolerance. If one fails, the other serves 100% of traffic. |
| Cache placement | Between FastAPI and database | Intercepts repeated queries after validation. Avoids caching errors or malformed requests. |
| Cache invalidation | TTL-based (30 seconds) | Simplicity over strict consistency. Acceptable for read-heavy order lookups; payment/inventory would require stricter guarantees. |
| Data persistence | PostgreSQL | Durability across restarts. Relational schema enforces data integrity. |

## Performance Results

### Baseline (No Cache — 50 VUs, `sleep(0.5)`)
- **Throughput:** 70.72 req/s (4,960 requests over 1m10s)
- **Latency (`http_req_duration`):** `avg=6.6ms`, `p(95)=12.41ms`, `max=52.62ms`
- **Error Rate:** 0.00% (9,920 / 9,920 checks passed)
- **Observation:** No bottleneck surfaced at ~70 req/s; unconstrained local PostgreSQL handles simple primary-key lookups (`GET /orders/{order_id}`) easily.

### Stress Test (No Cache — 200 VUs, No `sleep`)
- **Action Taken:** Removed `sleep(0.5)` and ramped up to 200 VUs in `load-test.js` to push RPS higher and surface a real bottleneck.
- **Throughput:** 141.91 req/s (12,758 requests over 1m30s)
- **Latency (`http_req_duration`):** `avg=518.89ms`, `med=75.59ms`, `p(95)=237.33ms`, `max=1m0s`
- **Error Rate:** 0.65% failed (84 request timeouts), 126 responses exceeded 500ms, 100 interrupted iterations
- **Observation:** Bottleneck surfaced around ~100+ VUs—unconstrained concurrent DB queries saturate the API/PostgreSQL connection pool, causing request timeouts (`max=1m0s`) and a ~78x jump in average latency (`6.6ms` → `518.89ms`).

### Post-Optimization (Redis Cache-Aside — 200 VUs, No `sleep`)
- **Action Taken:** Implemented Redis cache-aside in `app/main.py` (`GET /orders/{order_id}`) with a 30-second TTL and graceful fallback to PostgreSQL.
- **Throughput:** 452.34 req/s (27,143 requests over 1m0s) — **~3.2x higher**
- **Latency (`http_req_duration`):** `avg=240.17ms` (-53.7%), `med=95.91ms`, `p(95)=970.65ms`, `max=1.13s`
- **Error Rate:** 0.00% failed (0 timeouts, 0 interrupted iterations)
- **Observation:** Eliminated all database timeouts and more than tripled throughput. At 452 req/s, the bottleneck shifted from PostgreSQL to FastAPI worker concurrency.
