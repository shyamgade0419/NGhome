import { BadRequestException } from '@nestjs/common';
import { istDateString } from '../amenities/amenity-time';

/**
 * A due date must be after today (India). A bill published with a date already gone is fined within the hour, so a
 * mistyped date would charge every flat.
 */
export function assertFutureDueDate(dueDate: Date | string, now = new Date()): void {
  const day = (typeof dueDate === 'string' ? dueDate : dueDate.toISOString()).slice(0, 10);
  if (day <= istDateString(now)) {
    throw new BadRequestException('The due date must be a future date (tomorrow or later).');
  }
}
