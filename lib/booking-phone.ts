// Use exactly the same SQLite expression for the index and for quota lookups.
// Existing appointment snapshots already store the displayed phone in details.
export const PHONE_DIGITS_SQL = "replace(replace(replace(replace(replace(replace(json_extract(details, '$.phone'), '+', ''), ' ', ''), '(', ''), ')', ''), '.', ''), '-', '')";

export function equivalentPhoneDigits(phone: string): [string,string,string] {
  const dialed = phone.replace(/\D/g,"").replace(/^00/,"");
  const nationalNorthAmerican = /^[2-9]\d{2}[2-9]\d{6}$/;
  const international = nationalNorthAmerican.test(dialed) ? "1" + dialed : dialed;
  const local = international.startsWith("1") && nationalNorthAmerican.test(international.slice(1)) ? international.slice(1) : international;
  return [international,local,"00" + international];
}
