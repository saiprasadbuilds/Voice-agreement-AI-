export type RentalSubCategory = "residential" | "commercial" | "unknown";

export interface RentalAgreementFields {
  executionDate: string;
  executionPlace: string;
  firstPartyName: string;
  firstPartyRelation: string;
  firstPartyRelationName: string;
  firstPartyAge: string;
  firstPartyOccupation: string;
  firstPartyAddress: string;
  secondPartyName: string;
  secondPartyRelation: string;
  secondPartyRelationName: string;
  secondPartyAge: string;
  secondPartyOccupation: string;
  secondPartyAddress: string;
  propertyType: string;
  premisesAddress: string;
  usePurpose: string;
  durationMonths: string;
  startDate: string;
  endDate: string;
  monthlyRent: string;
  securityDeposit: string;
  rentDueDay: string;
  paymentMode: string;
  noticePeriodMonths: string;
  specialClauses: string[];
}

export const EMPTY_RENTAL_FIELDS: RentalAgreementFields = {
  executionDate: "",
  executionPlace: "",
  firstPartyName: "",
  firstPartyRelation: "S/o.",
  firstPartyRelationName: "",
  firstPartyAge: "",
  firstPartyOccupation: "",
  firstPartyAddress: "",
  secondPartyName: "",
  secondPartyRelation: "S/o.",
  secondPartyRelationName: "",
  secondPartyAge: "",
  secondPartyOccupation: "",
  secondPartyAddress: "",
  propertyType: "",
  premisesAddress: "",
  usePurpose: "",
  durationMonths: "11",
  startDate: "",
  endDate: "",
  monthlyRent: "",
  securityDeposit: "",
  rentDueDay: "10th",
  paymentMode: "Bank Transfer / UPI / Cash",
  noticePeriodMonths: "2",
  specialClauses: [],
};

export const FIELD_LABELS: Array<{
  key: keyof Omit<RentalAgreementFields, "specialClauses">;
  label: string;
  group: "Execution" | "Landlord" | "Tenant" | "Property" | "Commercials";
}> = [
  { key: "executionPlace", label: "City / Place", group: "Execution" },
  { key: "executionDate", label: "Agreement Date", group: "Execution" },
  { key: "firstPartyName", label: "Owner Name", group: "Landlord" },
  { key: "firstPartyRelationName", label: "Owner Father/Guardian", group: "Landlord" },
  { key: "firstPartyAge", label: "Owner Age", group: "Landlord" },
  { key: "firstPartyOccupation", label: "Owner Occupation", group: "Landlord" },
  { key: "firstPartyAddress", label: "Owner Address", group: "Landlord" },
  { key: "secondPartyName", label: "Tenant Name / Entity", group: "Tenant" },
  { key: "secondPartyRelationName", label: "Tenant Father/Rep", group: "Tenant" },
  { key: "secondPartyAge", label: "Tenant Age", group: "Tenant" },
  { key: "secondPartyOccupation", label: "Tenant Occupation", group: "Tenant" },
  { key: "secondPartyAddress", label: "Tenant Address", group: "Tenant" },
  { key: "propertyType", label: "Property Type", group: "Property" },
  { key: "premisesAddress", label: "Premises Address", group: "Property" },
  { key: "usePurpose", label: "Usage Purpose", group: "Property" },
  { key: "durationMonths", label: "Duration (Months)", group: "Commercials" },
  { key: "startDate", label: "Start Date", group: "Commercials" },
  { key: "endDate", label: "End Date", group: "Commercials" },
  { key: "monthlyRent", label: "Monthly Rent (INR)", group: "Commercials" },
  { key: "securityDeposit", label: "Security Deposit (INR)", group: "Commercials" },
  { key: "rentDueDay", label: "Rent Due Day", group: "Commercials" },
  { key: "paymentMode", label: "Payment Mode", group: "Commercials" },
  { key: "noticePeriodMonths", label: "Notice Period (Months)", group: "Commercials" },
];

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? " " + ONES[n % 10] : ""}`;
}

function threeDigitsToWords(n: number): string {
  if (n === 0) return "";
  if (n < 100) return twoDigitsToWords(n);
  const rem = n % 100;
  return `${ONES[Math.floor(n / 100)]} Hundred${rem ? " " + twoDigitsToWords(rem) : ""}`;
}

export function numberToIndianWords(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return "";
  const num = Number.parseInt(digits, 10);
  if (Number.isNaN(num) || num === 0) return "Zero";

  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigitsToWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rest) parts.push(threeDigitsToWords(rest));
  return parts.join(" ").trim();
}

export function formatIndianCurrency(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return "[AMOUNT]";
  const num = Number.parseInt(digits, 10);
  if (Number.isNaN(num)) return raw;
  const formatted = num.toLocaleString("en-IN");
  const words = numberToIndianWords(digits);
  return `Rs. ${formatted}/- (${words} Only)`;
}

export function valOrPlaceholder(val: string, fallback: string): string {
  return val && val.trim().length > 0 ? val.trim() : `[${fallback}]`;
}
