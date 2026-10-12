import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '@devflow/database';
import { KafkaModule } from '@devflow/kafka';
import { HealthController } from '@devflow/common';
import { AiReview } from './entities/ai-review.entity';
import { AiAnomaly } from './entities/ai-anomaly.entity';
import { ReviewController } from './controllers/review.controller';
import { ReviewService } from './services/review.service';
import { SummarizerController } from './controllers/summarizer.controller';
import { SummarizerService } from './services/summarizer.service';
import { AnomalyController } from './controllers/anomaly.controller';
import { AnomalyService } from './services/anomaly.service';
import { OpenAiService } from './services/openai.service';
import { AiConsumer } from './ai.consumer';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule.forRoot({
      database: 'devflow_ai',
      entities: [AiReview, AiAnomaly],
    }),
    TypeOrmModule.forFeature([AiReview, AiAnomaly]),
    KafkaModule.forRoot(),
  ],
  controllers: [
    ReviewController,
    SummarizerController,
    AnomalyController,
    HealthController,
  ],
  providers: [
    ReviewService,
    SummarizerService,
    AnomalyService,
    OpenAiService,
    AiConsumer,
  ],
})
export class AiModule {}
