"use client";

import React from "react";
import {
  formatIndianCurrency,
  numberToIndianWords,
  valOrPlaceholder,
  type RentalAgreementFields,
  type RentalSubCategory,
} from "@/lib/agreement";

interface AgreementPreviewProps {
  fields: RentalAgreementFields;
  subCategory: RentalSubCategory;
  stampMargin: boolean;
}

export function AgreementPreview({
  fields,
  subCategory,
  stampMargin,
}: AgreementPreviewProps) {
  const isCommercial = subCategory === "commercial";
  const defaultPropertyType = isCommercial
    ? "COMMERCIAL SHOP / PREMISES"
    : "RESIDENTIAL FLAT / HOUSE";
  const defaultUsePurpose = isCommercial
    ? "COMMERCIAL / BUSINESS PURPOSES"
    : "FAMILY RESIDENCY";

  const propertyType = fields.propertyType
    ? fields.propertyType.toUpperCase()
    : defaultPropertyType;
  const usePurpose = fields.usePurpose
    ? fields.usePurpose.toUpperCase()
    : defaultUsePurpose;

  const durationNum = valOrPlaceholder(fields.durationMonths, "MONTHS");
  const durationWords = fields.durationMonths
    ? numberToIndianWords(fields.durationMonths)
    : "Months";

  const rentFormatted = fields.monthlyRent
    ? formatIndianCurrency(fields.monthlyRent)
    : "Rs. [MONTHLY_RENT]/- ([RENT_IN_WORDS] Only)";
  const depositFormatted = fields.securityDeposit
    ? formatIndianCurrency(fields.securityDeposit)
    : "Rs. [SECURITY_DEPOSIT]/- ([DEPOSIT_IN_WORDS] Only)";

  return (
    <div
      id="agreement-printable"
      className="print-only-container space-y-6 font-serif text-[13.5px] leading-[1.65] text-slate-900"
    >
      {/* Page 1 */}
      <div className="stamp-page mx-auto max-w-[780px] rounded-lg border border-slate-300 bg-white p-10 shadow-xl">
        {stampMargin && (
          <div className="mb-8 flex h-44 items-center justify-center rounded border border-dashed border-slate-300 bg-slate-50/70 text-xs tracking-wider text-slate-400 uppercase no-print">
            Non-Judicial e-Stamp Paper Top Margin Area
          </div>
        )}
        {stampMargin && <div className="hidden h-44 print:block" />}

        <h1 className="mb-6 text-center text-lg font-bold tracking-wide underline underline-offset-4">
          {isCommercial ? "COMMERCIAL RENTAL AGREEMENT" : "RENTAL AGREEMENT"}
        </h1>

        <p className="mb-4 text-justify">
          This Rental Agreement is made and executed on this the{" "}
          <strong>{valOrPlaceholder(fields.executionDate, "EXECUTION_DATE")}</strong>{" "}
          at <strong>{valOrPlaceholder(fields.executionPlace, "PLACE")}</strong>, by and
          between:-
        </p>

        <p className="mb-3 text-justify">
          <strong>{valOrPlaceholder(fields.firstPartyName, "FIRST_PARTY_NAME")}</strong>{" "}
          {fields.firstPartyRelation || "S/o."}{" "}
          <strong>
            {valOrPlaceholder(fields.firstPartyRelationName, "FIRST_PARTY_FATHER_NAME")}
          </strong>
          , aged about{" "}
          <strong>{valOrPlaceholder(fields.firstPartyAge, "FIRST_PARTY_AGE")}</strong>{" "}
          years, Occupation:{" "}
          <strong>
            {valOrPlaceholder(fields.firstPartyOccupation, "FIRST_PARTY_OCCUPATION")}
          </strong>
          , R/o.{" "}
          <strong>
            {valOrPlaceholder(fields.firstPartyAddress, "FIRST_PARTY_ADDRESS")}
          </strong>
          ,
          <br />
          (Hereinafter called as <strong>&quot;OWNER / LANDLORD&quot;</strong> as of First
          Part).
        </p>

        <p className="my-3 text-center font-bold tracking-widest">AND</p>

        <p className="mb-4 text-justify">
          <strong>{valOrPlaceholder(fields.secondPartyName, "SECOND_PARTY_NAME")}</strong>{" "}
          {fields.secondPartyRelation || "S/o."}{" "}
          <strong>
            {valOrPlaceholder(
              fields.secondPartyRelationName,
              "SECOND_PARTY_FATHER_OR_REP"
            )}
          </strong>
          , aged about{" "}
          <strong>{valOrPlaceholder(fields.secondPartyAge, "SECOND_PARTY_AGE")}</strong>{" "}
          years, Occupation:{" "}
          <strong>
            {valOrPlaceholder(fields.secondPartyOccupation, "SECOND_PARTY_OCCUPATION")}
          </strong>
          , R/o.{" "}
          <strong>
            {valOrPlaceholder(fields.secondPartyAddress, "SECOND_PARTY_ADDRESS")}
          </strong>
          ,
          <br />
          (Hereinafter called as <strong>&quot;TENANT / LESSEE&quot;</strong> as of
          Second Part).
        </p>

        <p className="mb-3 text-justify">
          WHEREAS the terms <strong>&quot;OWNER / LANDLORD&quot;</strong> and{" "}
          <strong>&quot;TENANT / LESSEE&quot;</strong> shall mean and include their
          respective legal heirs, assignees, administrators, and representatives.
        </p>

        <p className="mb-3 text-justify">
          WHEREAS the First Party is the absolute owner and rightful title holder of{" "}
          <strong>{propertyType}</strong> situated at{" "}
          <strong>{valOrPlaceholder(fields.premisesAddress, "PREMISES_ADDRESS")}</strong>
          .
        </p>

        <p className="text-justify">
          AND WHEREAS the Tenant has approached the Landlord and requested to lease out
          the schedule property on monthly basis for{" "}
          {isCommercial ? "commercial / business" : "tenancy"} purpose, and the Landlord
          has agreed to the said offer on the following terms and conditions:
        </p>
      </div>

      {/* Page 2 */}
      <div className="stamp-page mx-auto max-w-[780px] rounded-lg border border-slate-300 bg-white p-10 shadow-xl">
        <h2 className="mb-5 text-center text-sm font-bold tracking-wide underline underline-offset-4">
          NOW THIS RENTAL AGREEMENT WITNESSETH AS FOLLOWS:-
        </h2>

        <ol className="list-none space-y-3 text-justify">
          <li>
            <strong>1)</strong> That the Landlord has granted and the Tenant has accepted
            the lease of the schedule property <strong>{propertyType}</strong> for a
            period of{" "}
            <strong>
              {durationNum} ({durationWords}) Months
            </strong>
            , commencing from{" "}
            <strong>{valOrPlaceholder(fields.startDate, "START_DATE")}</strong> to{" "}
            <strong>{valOrPlaceholder(fields.endDate, "END_DATE")}</strong>. The Landlord
            has agreed to deliver possession of the schedule property to the Tenant.
          </li>

          <li>
            <strong>2) RENT:</strong> The monthly rent payable by the TENANT to the
            LANDLORD / OWNER for the scheduled premises every month is{" "}
            <strong>{rentFormatted}</strong> for{" "}
            <strong>
              {durationNum} ({durationWords}) Months
            </strong>{" "}
            rent agreed.
          </li>

          <li>
            <strong>3) DEPOSIT:</strong> The Tenant has deposited with Landlord/Owner a
            sum of <strong>{depositFormatted}</strong> as a Security Deposit towards the
            scheduled premises which shall be refundable once inspected at the time of
            vacating the scheduled premises and the same does not carry any interest.
          </li>

          <li>
            <strong>4) DURATION OF LEASE:</strong> For a period of{" "}
            <strong>
              {durationNum} ({durationWords}) Months
            </strong>
            , commencing from{" "}
            <strong>{valOrPlaceholder(fields.startDate, "START_DATE")}</strong> to{" "}
            <strong>{valOrPlaceholder(fields.endDate, "END_DATE")}</strong>.
          </li>

          <li>
            <strong>5) MODE OF PAYMENT:</strong> The Rent shall be paid on or before{" "}
            <strong>{valOrPlaceholder(fields.rentDueDay, "DUE_DAY")}</strong> day of
            every succeeding calendar month by way of{" "}
            <strong>{valOrPlaceholder(fields.paymentMode, "PAYMENT_MODE")}</strong>{" "}
            without any delay.
          </li>

          <li>
            <strong>6) ELECTRICITY &amp; UTILITY CHARGES:</strong> The TENANT shall pay
            the Electricity Charges{isCommercial ? ", water, and commercial utility bills" : ""}{" "}
            to the concerned authority regularly on or before the due date.
          </li>

          <li>
            <strong>7) MAINTENANCE:</strong> The TENANT shall keep the scheduled premises
            clean and neat.
          </li>

          <li>
            <strong>8) TAXES:</strong> The LANDLORD / OWNER shall pay all the existing
            and future property taxes and any other municipal taxes levied by the
            appropriate authorities in respect of the scheduled premises.
          </li>

          <li>
            <strong>9) USE OF PREMISES:</strong> The TENANT shall use the scheduled
            premises for <strong>&quot;{usePurpose}&quot;</strong> only and the same
            shall not be used for any unlawful purpose.
          </li>

          <li>
            <strong>10) INSPECTION:</strong> The TENANT shall permit the LANDLORD / OWNER
            / Authorized agent to inspect the premises by giving prior intimation during
            reasonable hours of the day.
          </li>

          <li>
            <strong>11) NOTICE PERIOD:</strong> Either the OWNER or TENANT may terminate
            this agreement any time by giving{" "}
            <strong>
              {valOrPlaceholder(fields.noticePeriodMonths, "NOTICE_MONTHS")} months
            </strong>{" "}
            prior written notice.
          </li>

          <li>
            <strong>12) ALTERATION:</strong> Tenant shall not make any structural changes
            without Owner&apos;s prior written permission. Any damage beyond normal wear
            and tear will be recovered from the security deposit.
          </li>

          {fields.specialClauses?.map((clause, idx) => (
            <li key={idx}>
              <strong>{13 + idx}) SPECIAL CLAUSE:</strong> {clause}
            </li>
          ))}
        </ol>

        <p className="mt-6 text-justify">
          IN WITNESS WHEREOF THE LANDLORD / OWNER AND THE TENANT have set their
          respective signatures to this Rental Agreement on the day, month and year
          herein above mentioned in the presence of the following witnesses:
        </p>

        <div className="mt-8 grid grid-cols-2 gap-6 border border-slate-300 p-4 text-xs">
          <div>
            <p className="mb-4 font-bold uppercase">Witnesses:</p>
            <p className="mb-5">1. ___________________________</p>
            <p>2. ___________________________</p>
          </div>
          <div className="space-y-4 text-right">
            <div>
              <p className="font-bold uppercase">First Party (Owner / Lessor):</p>
              <p className="mt-1 font-semibold">
                {valOrPlaceholder(fields.firstPartyName, "OWNER_NAME")}
              </p>
            </div>
            <div>
              <p className="font-bold uppercase">Second Party (Tenant / Lessee):</p>
              <p className="mt-1 font-semibold">
                {valOrPlaceholder(fields.secondPartyName, "TENANT_NAME")}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
