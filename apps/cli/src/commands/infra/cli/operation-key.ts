import { generate as uuidv7 } from "jsr:@std/uuid@1.1.2/v7";
import * as v from "valibot";
import {
  type OperationKey,
  operationKey,
} from "../../../../../../packages/contracts/application.ts";

export function newOperationKey(): OperationKey {
  return v.parse(operationKey, uuidv7());
}
