-- Custom SQL migration file, put your code below! --
INSERT INTO `claim_factory` (`claim_id`, `factory_id`) SELECT `id`, `factory_id` FROM `node_claim` WHERE `factory_id` IS NOT NULL;
