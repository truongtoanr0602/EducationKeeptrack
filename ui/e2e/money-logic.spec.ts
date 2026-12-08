import { test, expect } from "@playwright/test";
import {
  amountInWords,
  caretAfterDigits,
  digitsOf,
  groupDigits,
} from "../src/money-input";

test("typed text keeps only digits, drops leading zeros and stops at the limit", () => {
  expect(digitsOf("1.500.000")).toBe("1500000");
  expect(digitsOf("1 500 000 đ")).toBe("1500000");
  expect(digitsOf("007")).toBe("7");
  expect(digitsOf("0")).toBe("0");
  expect(digitsOf("abc")).toBe("");
  expect(digitsOf("1234567", 4)).toBe("1234");
});

test("amounts are grouped by thousands with dots", () => {
  expect(groupDigits("")).toBe("");
  expect(groupDigits("500")).toBe("500");
  expect(groupDigits("1000")).toBe("1.000");
  expect(groupDigits("1500000")).toBe("1.500.000");
  expect(groupDigits("123456789012")).toBe("123.456.789.012");
});

test("the caret stays after the same digits when dots appear", () => {
  // "1500|" typed → shown "1.500", caret after the 4th digit = end.
  expect(caretAfterDigits("1.500", 4)).toBe(5);
  // Caret after the first digit of "1.500.000".
  expect(caretAfterDigits("1.500.000", 1)).toBe(1);
  // After the 2nd digit it skips the dot: "1.5|00.000".
  expect(caretAfterDigits("1.500.000", 2)).toBe(3);
  expect(caretAfterDigits("1.500.000", 0)).toBe(0);
});

test("amounts read in Vietnamese words", () => {
  expect(amountInWords("")).toBe("");
  expect(amountInWords("0")).toBe("Không đồng");
  expect(amountInWords("5")).toBe("Năm đồng");
  expect(amountInWords("10")).toBe("Mười đồng");
  expect(amountInWords("14")).toBe("Mười bốn đồng");
  expect(amountInWords("15")).toBe("Mười lăm đồng");
  expect(amountInWords("21")).toBe("Hai mươi mốt đồng");
  expect(amountInWords("24")).toBe("Hai mươi tư đồng");
  expect(amountInWords("25")).toBe("Hai mươi lăm đồng");
  expect(amountInWords("105")).toBe("Một trăm linh năm đồng");
  expect(amountInWords("110")).toBe("Một trăm mười đồng");
  expect(amountInWords("150000")).toBe("Một trăm năm mươi nghìn đồng");
  expect(amountInWords("1500000")).toBe("Một triệu năm trăm nghìn đồng");
  expect(amountInWords("1000005")).toBe("Một triệu không trăm linh năm đồng");
  expect(amountInWords("1005000")).toBe("Một triệu không trăm linh năm nghìn đồng");
  expect(amountInWords("2000000000")).toBe("Hai tỷ đồng");
  expect(amountInWords("2050000000")).toBe("Hai tỷ không trăm năm mươi triệu đồng");
  expect(amountInWords("1000000000000")).toBe("Một nghìn tỷ đồng");
});
