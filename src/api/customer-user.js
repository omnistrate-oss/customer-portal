import axios from "axios";

import refreshAwareAxios from "src/axios";

export function customerUserSignup(payload) {
  return axios.post(`/api/signup`, payload);
}

export function customerUserSignin(payload) {
  return axios.post(`/api/signin`, payload);
}

export function customerUserResetPassword(payload) {
  return axios.post(`/api/reset-password`, payload);
}

// For signed-in customers. This client renews an expired session and shows errors, but it sends signed-out visitors to
// /signin, so the public reset page can't use it.
export function customerUserSetPassword(payload) {
  return refreshAwareAxios.post(`/api/reset-password`, payload, { baseURL: "" });
}

export function getProviderOrgDetails() {
  return axios.get(`/api/provider-details`);
}

export function customerSignInWithIdentityProvider(payload) {
  return axios.post("/api/sign-in-with-idp", payload);
}
