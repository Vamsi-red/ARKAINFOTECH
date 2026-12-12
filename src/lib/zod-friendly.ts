import { z } from "zod";

// Plain-English fallback for validation rules without their own message (was: "Too big: expected string to have <=2000 characters").
// Messages written on a rule (e.g. .min(2, "Please enter your name")) still win.
z.config({
  customError: (iss) => {
    if (iss.code === "too_big") return iss.origin === "string" ? `Please keep this to ${iss.maximum} characters or fewer.` : `That number is too large (max ${iss.maximum}).`;
    if (iss.code === "too_small") return iss.origin === "string" ? (Number(iss.minimum) <= 1 ? "Please fill this in." : `Please enter at least ${iss.minimum} characters.`) : `That number is too small (min ${iss.minimum}).`;
    if (iss.code === "invalid_type") return "Please fill this in.";
    if (iss.code === "invalid_format") return iss.format === "email" ? "Please enter a valid email." : iss.format === "url" ? "Please enter a full link starting with https://" : "Please check this field.";
    if (iss.code === "invalid_value") return "Please pick one of the options.";
    return undefined;
  },
});
export { z };
