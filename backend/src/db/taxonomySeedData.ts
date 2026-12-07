export interface SeedIndustry {
  slug: string
  name: string
  description: string
  categories: Array<{
    name: string
    description?: string
    subcategories: Array<{
      name: string
      specializations: Array<{
        name: string
        businessTypes: string[]
      }>
    }>
  }>
}

function defaultTypesFor(specName: string): string[] {
  return [`${specName} Provider`, `${specName} Enterprise`]
}

export const TAXONOMY_SEED: SeedIndustry[] = [
  {
    slug: 'technology',
    name: 'Technology',
    description: 'Advanced computing architectures, semiconductors, autonomous intelligence and global network fabrics.',
    categories: [
      {
        name: 'Artificial Intelligence',
        description: 'Foundation models, neural architectures, computer vision, and cognitive computing systems.',
        subcategories: [
          {
            name: 'Foundation Models & Agents',
            specializations: [
              { name: 'Large Language Models (LLM)', businessTypes: ['Model Lab', 'AI Inference Platform'] },
              { name: 'Autonomous Agents', businessTypes: ['Agentic Workflow Vendor', 'Enterprise AI Copilot'] },
            ],
          },
          {
            name: 'Applied Perception',
            specializations: [
              { name: 'Computer Vision Systems', businessTypes: ['Visual Inspection Vendor', 'Spatial Vision Lab'] },
              { name: 'Neural Processing Units (NPUs)', businessTypes: ['AI Accelerator Fabless', 'Edge NPU Designer'] },
            ],
          },
        ],
      },
      {
        name: 'Robotics & Automation',
        description: 'Autonomous humanoid robotics, precision industrial manipulators, and robotic perception.',
        subcategories: [
          {
            name: 'Autonomous Robotics',
            specializations: [
              { name: 'Humanoid Robotics', businessTypes: ['Bipedal Robotics OEM', 'Industrial Humanoid Systems'] },
              { name: 'Autonomous Mobile Robots (AMRs)', businessTypes: ['Warehouse AMR Fleet', 'Factory Logistics Robotics'] },
            ],
          },
        ],
      },
      {
        name: 'Semiconductors & Silicon',
        description: 'Next-generation lithography, microchip packaging, photonic processors, and power silicon.',
        subcategories: [
          {
            name: 'Logic & Packaging',
            specializations: [
              { name: 'Sub-3nm Silicon Fabrication', businessTypes: ['Foundry Operator', 'Fabless IC Designer'] },
              { name: 'Photonic Integrated Circuits', businessTypes: ['Optical Interconnect Vendor', 'Silicon Photonics Lab'] },
            ],
          },
        ],
      },
      {
        name: 'Cloud & Quantum Computing',
        description: 'Hyperscale distributed cloud clusters, quantum computing runtimes, and edge fabrics.',
        subcategories: [
          {
            name: 'Quantum & Hyperscale Compute',
            specializations: [
              { name: 'Topological Quantum Qubits', businessTypes: ['Quantum Hardware Maker', 'Quantum Cloud Runtime'] },
              { name: 'Hyperscale Cloud Compute', businessTypes: ['Cloud Infrastructure Provider', 'Sovereign Cloud Operator'] },
            ],
          },
        ],
      },
      {
        name: 'Cybersecurity & Trust',
        description: 'Zero-trust network frameworks, post-quantum cryptographic security, and automated threat defense.',
        subcategories: [
          {
            name: 'Cryptographic & Zero-Trust Systems',
            specializations: [
              { name: 'Post-Quantum Cryptography', businessTypes: ['Security Protocol Vendor', 'HSM Manufacturer'] },
              { name: 'Zero-Trust Architecture', businessTypes: ['Identity Security SaaS', 'Network Microsegmentation'] },
            ],
          },
        ],
      },
      {
        name: 'Telecommunications',
        description: 'Next-generation 6G cellular infrastructure, low-earth orbit constellations, and optical transmission.',
        subcategories: [
          {
            name: 'Satellite & Optical Networks',
            specializations: [
              { name: 'LEO Satellite Constellations', businessTypes: ['Satellite Operator', 'Ground Station Network'] },
              { name: 'Open-RAN Infrastructure', businessTypes: ['Telecom Equipment Vendor', 'Private 5G Integrator'] },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'manufacturing',
    name: 'Manufacturing',
    description: 'Precision industrial fabrication, aerospace assembly lines, automated supply chains and advanced metallurgy.',
    categories: [
      {
        name: 'Aerospace & Defense',
        subcategories: [
          {
            name: 'Launch & Airframes',
            specializations: [
              { name: 'Commercial Space Launchers', businessTypes: defaultTypesFor('Space Launch') },
              { name: 'Avionics Navigation Flight Systems', businessTypes: defaultTypesFor('Avionics') },
            ],
          },
        ],
      },
      {
        name: 'Automotive & Clean Mobility',
        subcategories: [
          {
            name: 'Electrified Powertrains',
            specializations: [
              { name: 'Solid-State EV Powertrains', businessTypes: defaultTypesFor('EV Powertrain') },
              { name: 'Hydrogen Fuel Cell Vehicles', businessTypes: defaultTypesFor('Hydrogen Mobility') },
            ],
          },
        ],
      },
      {
        name: 'Heavy Industrial Equipment',
        subcategories: [
          {
            name: 'Industrial Machinery',
            specializations: [
              { name: 'Industrial Steam Turbines', businessTypes: defaultTypesFor('Turbine Engineering') },
            ],
          },
        ],
      },
      {
        name: 'Precision Machining & Tooling',
        subcategories: [
          {
            name: 'CNC & Metrology',
            specializations: [
              { name: '5-Axis High-Speed CNC', businessTypes: defaultTypesFor('Precision CNC') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'software',
    name: 'Software',
    description: 'Mission-critical enterprise software, database engines, developer toolchains and operational applications.',
    categories: [
      {
        name: 'Enterprise Cloud Infrastructure',
        subcategories: [
          {
            name: 'Distributed Data & Orchestration',
            specializations: [
              { name: 'Distributed SQL Databases', businessTypes: defaultTypesFor('Database Engine') },
              { name: 'Kubernetes Orchestration', businessTypes: defaultTypesFor('Container Platform') },
            ],
          },
        ],
      },
      {
        name: 'Developer Tooling & DevOps',
        subcategories: [
          {
            name: 'CI/CD & Observability',
            specializations: [
              { name: 'Automated CI/CD Orchestration', businessTypes: defaultTypesFor('DevOps SaaS') },
              { name: 'Observability & Distributed Tracing', businessTypes: defaultTypesFor('Telemetry Platform') },
            ],
          },
        ],
      },
      {
        name: 'ERP & Operations Systems',
        subcategories: [
          {
            name: 'Enterprise Resource Platforms',
            specializations: [
              { name: 'Cloud Enterprise Resource Planning', businessTypes: defaultTypesFor('Enterprise ERP') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'services',
    name: 'Services',
    description: 'International management consulting, cross-border legal institutions, corporate auditing and strategic advisory.',
    categories: [
      {
        name: 'Strategy & Management Consulting',
        subcategories: [
          {
            name: 'Board & Sovereign Advisory',
            specializations: [
              { name: 'Cross-Border M&A Advisory', businessTypes: defaultTypesFor('Strategy Firm') },
            ],
          },
        ],
      },
      {
        name: 'Legal & International Compliance',
        subcategories: [
          {
            name: 'Regulatory Practice',
            specializations: [
              { name: 'International Trade Law', businessTypes: defaultTypesFor('Legal Practice') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'retail',
    name: 'Retail',
    description: 'International consumer marketplaces, omnichannel fulfillment, direct-to-consumer networks and luxury brands.',
    categories: [
      {
        name: 'E-Commerce Platforms & Infrastructure',
        subcategories: [
          {
            name: 'Global Commerce',
            specializations: [
              { name: 'Cross-Border Digital Marketplaces', businessTypes: defaultTypesFor('Marketplace Operator') },
            ],
          },
        ],
      },
      {
        name: 'Luxury Goods & Haute Horlogerie',
        subcategories: [
          {
            name: 'Artisanal Houses',
            specializations: [
              { name: 'Swiss & French Horology', businessTypes: defaultTypesFor('Luxury Maison') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'finance',
    name: 'Finance',
    description: 'Tier-one institutional banking, fintech infrastructure, sovereign wealth, venture capital and capital markets.',
    categories: [
      {
        name: 'Institutional Banking & Treasury',
        subcategories: [
          {
            name: 'Settlement & Liquidity',
            specializations: [
              { name: 'Cross-Border Settlement Rails', businessTypes: defaultTypesFor('Institutional Settlement') },
            ],
          },
        ],
      },
      {
        name: 'FinTech & Payments Infrastructure',
        subcategories: [
          {
            name: 'Merchant & Clearing Systems',
            specializations: [
              { name: 'Multi-Currency Payment Gateways', businessTypes: defaultTypesFor('Payment Processor') },
            ],
          },
        ],
      },
      {
        name: 'Capital Markets & Electronic Trading',
        subcategories: [
          {
            name: 'Exchange & Custody',
            specializations: [
              { name: 'Institutional Digital Assets', businessTypes: defaultTypesFor('Regulated Custodian') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'healthcare',
    name: 'Healthcare',
    description: 'Therapeutic biotechnology, robotic surgical systems, genomic sequencing laboratories and clinical technologies.',
    categories: [
      {
        name: 'Biotechnology & Gene Therapies',
        subcategories: [
          {
            name: 'Cellular & Molecular Therapeutics',
            specializations: [
              { name: 'Personalized Gene-Editing', businessTypes: defaultTypesFor('Biotech Lab') },
            ],
          },
        ],
      },
      {
        name: 'Robotic Surgery & Medical Devices',
        subcategories: [
          {
            name: 'Clinical Robotics',
            specializations: [
              { name: 'Microsurgical Robotics', businessTypes: defaultTypesFor('MedTech OEM') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'agriculture',
    name: 'Agriculture',
    description: 'Precision agronomy, automated harvest systems, controlled-environment vertical farming and regenerative soil science.',
    categories: [
      {
        name: 'AgTech & Precision Farming',
        subcategories: [
          {
            name: 'Telemetry & Soil Carbon',
            specializations: [
              { name: 'Satellite Agroforestry', businessTypes: defaultTypesFor('AgTech Platform') },
            ],
          },
        ],
      },
      {
        name: 'Vertical Farming & Cleanrooms',
        subcategories: [
          {
            name: 'Controlled-Environment Produce',
            specializations: [
              { name: 'Hydroponic Urban Farms', businessTypes: defaultTypesFor('Controlled Agriculture') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'energy',
    name: 'Energy',
    description: 'Renewable power grids, green hydrogen synthesis, long-duration energy storage and industrial carbon capture.',
    categories: [
      {
        name: 'Solar & Photovoltaic Systems',
        subcategories: [
          {
            name: 'Utility-Scale Generation',
            specializations: [
              { name: 'Perovskite Tandem Solar', businessTypes: defaultTypesFor('Solar Utility') },
            ],
          },
        ],
      },
      {
        name: 'Green Hydrogen & Synthetic Fuels',
        subcategories: [
          {
            name: 'Electrolysis & Maritime Fuel',
            specializations: [
              { name: 'Liquid Hydrogen Synthesis', businessTypes: defaultTypesFor('Hydrogen Producer') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'logistics',
    name: 'Logistics',
    description: 'Autonomous maritime freight, automated deepwater ports, intermodal rail logistics and cold-chain corridors.',
    categories: [
      {
        name: 'Maritime Freight & Smart Ports',
        subcategories: [
          {
            name: 'Deepwater Port Telemetry',
            specializations: [
              { name: 'Automated Container Terminals', businessTypes: defaultTypesFor('Port Operator') },
            ],
          },
        ],
      },
      {
        name: 'Robotic Warehousing & ASRS',
        subcategories: [
          {
            name: 'Cold-Chain & Fulfillment',
            specializations: [
              { name: 'Autonomous Cold-Chain Hubs', businessTypes: defaultTypesFor('Logistics Network') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'education',
    name: 'Education',
    description: 'Higher education technologies, institutional research networks, workforce transformation and credential systems.',
    categories: [
      {
        name: 'Higher Education & Academic Portals',
        subcategories: [
          {
            name: 'Research & Accreditation',
            specializations: [
              { name: 'Verifiable Academic Credentials', businessTypes: defaultTypesFor('EdTech Institution') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'media-entertainment',
    name: 'Media & Entertainment',
    description: 'Digital broadcasting networks, real-time virtual production, spatial audio and interactive publishing platforms.',
    categories: [
      {
        name: 'Virtual Production & VFX Studios',
        subcategories: [
          {
            name: 'Real-Time Cinema',
            specializations: [
              { name: 'LED Volume Soundstages', businessTypes: defaultTypesFor('Production Studio') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'mining-quarrying',
    name: 'Mining & Quarrying',
    description: 'The extraction of mineral resources, dimension stone and aggregates, supported by exploration, mine services and site rehabilitation.',
    categories: [
      {
        name: 'Mineral Extraction',
        subcategories: [
          {
            name: 'Surface & Underground Mining',
            specializations: [
              { name: 'Critical Minerals Extraction', businessTypes: defaultTypesFor('Mining Operator') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'water-supply-waste',
    name: 'Water Supply & Waste Management',
    description: 'Public and industrial water systems spanning drinking-water treatment, wastewater services and materials recovery.',
    categories: [
      {
        name: 'Water Collection & Treatment',
        subcategories: [
          {
            name: 'Desalination & Potable Systems',
            specializations: [
              { name: 'Membrane Desalination', businessTypes: defaultTypesFor('Water Utility') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'construction',
    name: 'Construction',
    description: 'The planning and delivery of buildings, civil infrastructure and industrial facilities, alongside specialist trades.',
    categories: [
      {
        name: 'Civil Infrastructure',
        subcategories: [
          {
            name: 'Transport & Utility Works',
            specializations: [
              { name: 'High-Speed Rail Engineering', businessTypes: defaultTypesFor('Infrastructure Contractor') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'accommodation-food-services',
    name: 'Accommodation & Food Services',
    description: 'Guest accommodation, dining and beverage businesses delivering hospitality experiences for travelers and events.',
    categories: [
      {
        name: 'Accommodation Services',
        subcategories: [
          {
            name: 'Hotels & Resorts',
            specializations: [
              { name: 'Luxury Hospitality Groups', businessTypes: defaultTypesFor('Hospitality Group') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'real-estate',
    name: 'Real Estate',
    description: 'Property development, transactions and operations across residential, commercial, industrial and specialist real estate.',
    categories: [
      {
        name: 'Property Development',
        subcategories: [
          {
            name: 'Commercial & Data Center Real Estate',
            specializations: [
              { name: 'Industrial Logistics Parks', businessTypes: defaultTypesFor('Real Estate Developer') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'professional-scientific-technical',
    name: 'Professional, Scientific & Technical Activities',
    description: 'Knowledge-intensive practices applying specialized expertise in design, engineering, research and testing.',
    categories: [
      {
        name: 'Architecture & Engineering',
        subcategories: [
          {
            name: 'Structural & Spatial Planning',
            specializations: [
              { name: 'Sustainable Urban Engineering', businessTypes: defaultTypesFor('Engineering Consultancy') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'administrative-support',
    name: 'Administrative & Support Services',
    description: 'Operational support organizations supplying administrative, staffing, facility, security and business-process services.',
    categories: [
      {
        name: 'Facilities Support',
        subcategories: [
          {
            name: 'Enterprise Site Operations',
            specializations: [
              { name: 'Integrated Facility Management', businessTypes: defaultTypesFor('Facility Operator') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'public-administration-defence',
    name: 'Public Administration & Defence',
    description: 'Institutions carrying out public governance, justice, civil protection, national defence and regulatory responsibilities.',
    categories: [
      {
        name: 'Public Policy & Regulation',
        subcategories: [
          {
            name: 'Standards & Compliance Bodies',
            specializations: [
              { name: 'Sovereign Digital Identity', businessTypes: defaultTypesFor('Public Registry') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'arts-sports-recreation',
    name: 'Arts, Sports & Recreation',
    description: 'Organizations creating and presenting cultural work, operating sports and fitness programs, and managing venues.',
    categories: [
      {
        name: 'Cultural Heritage',
        subcategories: [
          {
            name: 'Museums & Venues',
            specializations: [
              { name: 'International Exhibition Centers', businessTypes: defaultTypesFor('Cultural Institution') },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'international-household',
    name: 'International Organizations & Household Activities',
    description: 'Classification for international bodies and diplomatic missions alongside household employment and production.',
    categories: [
      {
        name: 'International Organizations',
        subcategories: [
          {
            name: 'Multilateral Development',
            specializations: [
              { name: 'Intergovernmental Treaty Bodies', businessTypes: defaultTypesFor('International Institution') },
            ],
          },
        ],
      },
    ],
  },
]
