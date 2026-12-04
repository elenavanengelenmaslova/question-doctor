forbid(
  principal == AgentCore::IamEntity::"arn:aws:sts::${AWS::AccountId}:assumed-role/questiondoctor-harness-role",
  action == AgentCore::Action::"review___review_question",
  resource == AgentCore::Gateway::"${ToolGateway.GatewayArn}"
) when {
  context.input.inspectionId like "*#*" || context.input.inspectionId like "*/*" ||
  context.input.inspectionId like "* *" || context.input.inspectionId like "*:*" ||
  context.input.inspectionId like "*.*"
};
