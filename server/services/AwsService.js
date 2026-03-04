const { EC2Client, DescribeInstancesCommand, StartInstancesCommand, StopInstancesCommand } = require('@aws-sdk/client-ec2');
const { CloudTrailClient, LookupEventsCommand } = require('@aws-sdk/client-cloudtrail');
const { CostExplorerClient, GetCostAndUsageCommand } = require('@aws-sdk/client-cost-explorer');

// On-demand Linux pricing (us-east-1 baseline, $/hr)
const HOURLY_PRICING = {
  // T2
  't2.nano': 0.0058, 't2.micro': 0.0116, 't2.small': 0.023, 't2.medium': 0.0464,
  't2.large': 0.0928, 't2.xlarge': 0.1856, 't2.2xlarge': 0.3712,
  // T3
  't3.nano': 0.0052, 't3.micro': 0.0104, 't3.small': 0.0208, 't3.medium': 0.0416,
  't3.large': 0.0832, 't3.xlarge': 0.1664, 't3.2xlarge': 0.3328,
  // T3a
  't3a.nano': 0.0047, 't3a.micro': 0.0094, 't3a.small': 0.0188, 't3a.medium': 0.0376,
  't3a.large': 0.0752, 't3a.xlarge': 0.1504, 't3a.2xlarge': 0.3008,
  // T4g (Graviton2)
  't4g.nano': 0.0042, 't4g.micro': 0.0084, 't4g.small': 0.0168, 't4g.medium': 0.0336,
  't4g.large': 0.0672, 't4g.xlarge': 0.1344, 't4g.2xlarge': 0.2688,
  // M5
  'm5.large': 0.096, 'm5.xlarge': 0.192, 'm5.2xlarge': 0.384, 'm5.4xlarge': 0.768,
  'm5.8xlarge': 1.536, 'm5.12xlarge': 2.304, 'm5.16xlarge': 3.072,
  // M5a
  'm5a.large': 0.086, 'm5a.xlarge': 0.172, 'm5a.2xlarge': 0.344, 'm5a.4xlarge': 0.688,
  // M6i
  'm6i.large': 0.096, 'm6i.xlarge': 0.192, 'm6i.2xlarge': 0.384,
  'm6i.4xlarge': 0.768, 'm6i.8xlarge': 1.536, 'm6i.12xlarge': 2.304,
  // M6g (Graviton2)
  'm6g.medium': 0.0385, 'm6g.large': 0.077, 'm6g.xlarge': 0.154,
  'm6g.2xlarge': 0.308, 'm6g.4xlarge': 0.616, 'm6g.8xlarge': 1.232,
  // M6a (AMD)
  'm6a.large': 0.0864, 'm6a.xlarge': 0.1728, 'm6a.2xlarge': 0.3456,
  'm6a.4xlarge': 0.6912, 'm6a.8xlarge': 1.3824,
  // M7i
  'm7i.large': 0.1008, 'm7i.xlarge': 0.2016, 'm7i.2xlarge': 0.4032,
  'm7i.4xlarge': 0.8064, 'm7i.8xlarge': 1.6128,
  // M7g (Graviton3)
  'm7g.medium': 0.0408, 'm7g.large': 0.0816, 'm7g.xlarge': 0.1632,
  'm7g.2xlarge': 0.3264, 'm7g.4xlarge': 0.6528, 'm7g.8xlarge': 1.3056,
  // M7a (AMD)
  'm7a.medium': 0.049, 'm7a.large': 0.1152, 'm7a.xlarge': 0.2304,
  'm7a.2xlarge': 0.4608, 'm7a.4xlarge': 0.9216,
  // C5
  'c5.large': 0.085, 'c5.xlarge': 0.17, 'c5.2xlarge': 0.34, 'c5.4xlarge': 0.68,
  'c5.9xlarge': 1.53, 'c5.12xlarge': 2.04,
  // C6i
  'c6i.large': 0.085, 'c6i.xlarge': 0.17, 'c6i.2xlarge': 0.34,
  'c6i.4xlarge': 0.68, 'c6i.8xlarge': 1.36, 'c6i.12xlarge': 2.04,
  // C6g (Graviton2)
  'c6g.medium': 0.034, 'c6g.large': 0.068, 'c6g.xlarge': 0.136,
  'c6g.2xlarge': 0.272, 'c6g.4xlarge': 0.544, 'c6g.8xlarge': 1.088,
  // C6a (AMD)
  'c6a.large': 0.0765, 'c6a.xlarge': 0.153, 'c6a.2xlarge': 0.306,
  'c6a.4xlarge': 0.612, 'c6a.8xlarge': 1.224,
  // C7i
  'c7i.large': 0.0893, 'c7i.xlarge': 0.1786, 'c7i.2xlarge': 0.3572,
  'c7i.4xlarge': 0.7144, 'c7i.8xlarge': 1.4288,
  // C8i (5th Gen Intel Xeon)
  'c8i.large': 0.0892, 'c8i.xlarge': 0.1784, 'c8i.2xlarge': 0.3568,
  'c8i.4xlarge': 0.7136, 'c8i.8xlarge': 1.4272, 'c8i.12xlarge': 2.1408,
  'c8i.16xlarge': 2.8544, 'c8i.24xlarge': 4.2816, 'c8i.48xlarge': 8.5632,
  // C7g (Graviton3)
  'c7g.medium': 0.0363, 'c7g.large': 0.0725, 'c7g.xlarge': 0.145,
  'c7g.2xlarge': 0.29, 'c7g.4xlarge': 0.58, 'c7g.8xlarge': 1.16,
  // C7a (AMD)
  'c7a.medium': 0.0459, 'c7a.large': 0.10208, 'c7a.xlarge': 0.20416,
  'c7a.2xlarge': 0.40832, 'c7a.4xlarge': 0.81664,
  // R5
  'r5.large': 0.126, 'r5.xlarge': 0.252, 'r5.2xlarge': 0.504,
  'r5.4xlarge': 1.008, 'r5.8xlarge': 2.016,
  // R6i
  'r6i.large': 0.126, 'r6i.xlarge': 0.252, 'r6i.2xlarge': 0.504,
  'r6i.4xlarge': 1.008, 'r6i.8xlarge': 2.016,
  // R6g (Graviton2)
  'r6g.medium': 0.0504, 'r6g.large': 0.1008, 'r6g.xlarge': 0.2016,
  'r6g.2xlarge': 0.4032, 'r6g.4xlarge': 0.8064,
  // R6a (AMD)
  'r6a.large': 0.1134, 'r6a.xlarge': 0.2268, 'r6a.2xlarge': 0.4536,
  'r6a.4xlarge': 0.9072,
  // R7i
  'r7i.large': 0.1323, 'r7i.xlarge': 0.2646, 'r7i.2xlarge': 0.5292,
  'r7i.4xlarge': 1.0584,
  // R7g (Graviton3)
  'r7g.medium': 0.0635, 'r7g.large': 0.127, 'r7g.xlarge': 0.254,
  'r7g.2xlarge': 0.508, 'r7g.4xlarge': 1.016,
  // GPU — G4dn (T4)
  'g4dn.xlarge': 0.526, 'g4dn.2xlarge': 0.752, 'g4dn.4xlarge': 1.204,
  'g4dn.8xlarge': 2.264, 'g4dn.12xlarge': 3.912, 'g4dn.16xlarge': 4.528,
  // GPU — G5 (A10G)
  'g5.xlarge': 1.006, 'g5.2xlarge': 1.212, 'g5.4xlarge': 1.624,
  'g5.8xlarge': 2.448, 'g5.12xlarge': 5.672, 'g5.16xlarge': 4.096, 'g5.24xlarge': 8.144, 'g5.48xlarge': 16.288,
  // GPU — G6 (L4)
  'g6.xlarge': 0.505, 'g6.2xlarge': 0.759, 'g6.4xlarge': 1.267,
  'g6.8xlarge': 2.283, 'g6.12xlarge': 4.602, 'g6.16xlarge': 4.566,
  'g6.24xlarge': 8.066, 'g6.48xlarge': 13.397,
  // GPU — G6e (L40S)
  'g6e.xlarge': 2.505, 'g6e.2xlarge': 4.013, 'g6e.4xlarge': 7.029,
  'g6e.8xlarge': 12.302, 'g6e.12xlarge': 16.824, 'g6e.16xlarge': 21.348,
  'g6e.24xlarge': 30.396, 'g6e.48xlarge': 60.792,
  // GPU — P3/P4
  'p3.2xlarge': 3.06, 'p3.8xlarge': 12.24, 'p3.16xlarge': 24.48,
  'p4d.24xlarge': 32.77,
};

function toDateStr(d) {
  return d.toISOString().slice(0, 10);
}

function getTagValue(tags, ...keys) {
  if (!tags) return null;
  for (const key of keys) {
    const tag = tags.find(t => t.Key && t.Key.toLowerCase() === key.toLowerCase());
    if (tag && tag.Value) return tag.Value;
  }
  return null;
}

function formatUptime(ms) {
  if (ms <= 0) return '0m';
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function estimateCost(instanceType, launchTime, state) {
  if (state !== 'running' || !launchTime) return null;
  const hourlyRate = HOURLY_PRICING[instanceType];
  if (!hourlyRate) {
    console.warn(`[AwsService] No pricing found for instance type: ${instanceType} — add it to HOURLY_PRICING`);
    return null;
  }
  const uptimeHours = (Date.now() - new Date(launchTime).getTime()) / 3_600_000;
  return parseFloat((hourlyRate * uptimeHours).toFixed(4));
}

class AwsService {
  constructor(accessKeyId, secretAccessKey) {
    this.credentials = { accessKeyId, secretAccessKey };
  }

  _client(region) {
    return new EC2Client({ region, credentials: this.credentials });
  }

  // Returns a map of { instanceId -> username } for the most recent StartInstances event per instance
  async _getStartedByMap(region) {
    try {
      const client = new CloudTrailClient({ region, credentials: this.credentials });
      const command = new LookupEventsCommand({
        LookupAttributes: [{ AttributeKey: 'EventName', AttributeValue: 'StartInstances' }],
        MaxResults: 50,
      });
      const response = await client.send(command);
      const map = {};
      for (const event of response.Events || []) {
        const username = event.Username;
        if (!username) continue;
        for (const resource of event.Resources || []) {
          if (resource.ResourceType === 'AWS::EC2::Instance' && !map[resource.ResourceName]) {
            map[resource.ResourceName] = username; // first = most recent (events are newest-first)
          }
        }
      }
      return map;
    } catch (err) {
      console.warn(`[AwsService] CloudTrail lookup failed for ${region}: ${err.message}`);
      return {};
    }
  }

  async getInstances(regions) {
    const results = await Promise.allSettled(
      regions.map(region => this._getRegionInstances(region))
    );

    const instances = [];
    for (const result of results) {
      if (result.status === 'fulfilled') {
        instances.push(...result.value);
      }
    }
    return instances;
  }

  async _getRegionInstances(region) {
    const client = this._client(region);
    const [response, startedByMap] = await Promise.all([
      client.send(new DescribeInstancesCommand({ MaxResults: 100 })),
      this._getStartedByMap(region),
    ]);

    const instances = [];
    for (const reservation of response.Reservations || []) {
      for (const inst of reservation.Instances || []) {
        const tags = inst.Tags || [];
        const name = getTagValue(tags, 'Name') || inst.InstanceId;
        const launchedBy =
          getTagValue(tags, 'LaunchedBy', 'Owner', 'User', 'CreatedBy') ||
          inst.KeyName ||
          null;

        const state = inst.State?.Name || 'unknown';
        const launchTime = inst.LaunchTime ? new Date(inst.LaunchTime) : null;
        const uptimeMs = (state === 'running' && launchTime)
          ? Date.now() - launchTime.getTime()
          : 0;

        instances.push({
          instanceId: inst.InstanceId,
          name,
          state,
          instanceType: inst.InstanceType,
          region,
          launchTime: launchTime ? launchTime.toISOString() : null,
          launchedBy,
          uptime: formatUptime(uptimeMs),
          uptimeMs,
          estimatedCost: estimateCost(inst.InstanceType, launchTime, state),
          hourlyRate: HOURLY_PRICING[inst.InstanceType] || null,
          publicIp: inst.PublicIpAddress || null,
          privateIp: inst.PrivateIpAddress || null,
          platform: inst.Platform || 'linux',
          lastStartedBy: startedByMap[inst.InstanceId] || null,
        });
      }
    }
    return instances;
  }

  async getCosts() {
    const client = new CostExplorerClient({
      region: 'us-east-1',
      credentials: this.credentials,
    });

    const now = new Date();
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
    const thisSunday = new Date(now); thisSunday.setDate(now.getDate() - now.getDay());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const sumResult = (result) =>
      result.ResultsByTime.reduce((sum, r) => sum + parseFloat(r.Total.UnblendedCost.Amount || 0), 0);

    const params = (start, end) => ({
      TimePeriod: { Start: toDateStr(start), End: toDateStr(end) },
      Granularity: 'DAILY',
      Metrics: ['UnblendedCost'],
      Filter: {
        Dimensions: { Key: 'SERVICE', Values: ['Amazon Elastic Compute Cloud - Compute'] },
      },
    });

    const [daily, weekly, monthly] = await Promise.all([
      client.send(new GetCostAndUsageCommand(params(now, tomorrow))),
      client.send(new GetCostAndUsageCommand(params(thisSunday, tomorrow))),
      client.send(new GetCostAndUsageCommand(params(monthStart, tomorrow))),
    ]);

    return {
      daily: parseFloat(sumResult(daily).toFixed(4)),
      weekly: parseFloat(sumResult(weekly).toFixed(4)),
      monthly: parseFloat(sumResult(monthly).toFixed(4)),
    };
  }

  async startInstance(region, instanceId) {
    const client = this._client(region);
    const command = new StartInstancesCommand({ InstanceIds: [instanceId] });
    const response = await client.send(command);
    return response.StartingInstances?.[0]?.CurrentState?.Name || 'pending';
  }

  async stopInstance(region, instanceId) {
    const client = this._client(region);
    const command = new StopInstancesCommand({ InstanceIds: [instanceId] });
    const response = await client.send(command);
    return response.StoppingInstances?.[0]?.CurrentState?.Name || 'stopping';
  }

  async forceStopInstance(region, instanceId) {
    const client = this._client(region);
    const command = new StopInstancesCommand({ InstanceIds: [instanceId], Force: true });
    const response = await client.send(command);
    return response.StoppingInstances?.[0]?.CurrentState?.Name || 'stopping';
  }
}

module.exports = AwsService;
