import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "20s", target: 100 }, // ramp up to 100 virtual users
    { duration: "30s", target: 200 }, // ramp up to 200 virtual users
    { duration: "10s", target: 0 },   // ramp down to 0
  ],
};

export default function () {
  // Pick a random order ID between 1 and 10
  const orderId = Math.floor(Math.random() * 10) + 1;
  const res = http.get(`http://localhost/orders/${orderId}`);

  check(res, {
    "status is 200": (r) => r.status === 200,
    "response time < 500ms": (r) => r.timings.duration < 500,
  });
}
