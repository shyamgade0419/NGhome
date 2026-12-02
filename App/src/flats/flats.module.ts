import { Module } from '@nestjs/common';
import { FlatsService } from './flats.service';
import { FlatsController } from './flats.controller';
import { FlatContactsService } from './flat-contacts.service';
import { FlatContactsController, InvitesController } from './flat-contacts.controller';

@Module({
  providers: [FlatsService, FlatContactsService],
  controllers: [FlatsController, FlatContactsController, InvitesController],
  exports: [FlatsService],
})
export class FlatsModule {}
